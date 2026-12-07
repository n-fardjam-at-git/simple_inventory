import { loadAnalysisParameters, reorderParameters } from "@/lib/analysis-parameters";
import { requireRoles } from "@/lib/auth";
import { cuttingStatusOpen } from "@/lib/cutting-order";
import { createClient } from "@/lib/supabase/server";
import { byCatalog, daysBetween, perWeek, reorderPlan, todayISO, type ComingCutting } from "@/lib/sales-analysis";
import { asSeasonRows } from "@/lib/season";
import { SalesAnalysisWorkspace } from "./SalesAnalysisWorkspace";
import type { SalesPeriod, SalesProduct } from "./types";

function one<T>(raw: unknown): T | null {
  return (Array.isArray(raw) ? raw[0] : raw) as T | null;
}

type LotEmbed = {
  brand_id: string | null;
  lot_no: string | null;
  article: string | null;
  color_num: string | number | null;
  brands: { name: string } | { name: string }[] | null;
};

type ModelEmbed = {
  id: string;
  name: string | null;
  item_id: string | null;
  items: { name: string | null } | { name: string | null }[] | null;
};

type ProductRow = {
  id: string;
  name: string | null;
  last_arrived: string | null;
  stock_level: number | null;
  is_active: boolean;
  availability: string | null;
  collection_id: string | null;
  collections: { name: string | null } | { name: string | null }[] | null;
  lots: LotEmbed | LotEmbed[] | null;
  models: ModelEmbed | ModelEmbed[] | null;
};

type SpanRow = {
  id: string;
  product_id: string;
  arrived_on: string;
  stock_level: number;
  next_arrived_on: string;
  on_hand_before: number;
};

type CuttingEmbed = {
  order_num: number | null;
  arrival_date: string | null;
  date_submitted: string | null;
  status: unknown;
};

export default async function SalesAnalysisPage() {
  await requireRoles(["admin"]);
  const supabase = await createClient();
  const today = todayISO();
  const catalog = await loadAnalysisParameters();
  const parameters = reorderParameters(catalog);
  const [productsRes, inventoryRes, spansRes, cuttingRes, orderLinesRes, orderCellsRes, seasonsRes] =
    await Promise.all([
    supabase
      .from("products")
      .select(
        "id, name, last_arrived, stock_level, is_active, availability, collection_id, collections ( name ), lots ( brand_id, lot_no, article, color_num, brands ( name ) ), models ( id, name, item_id, items ( name ) )",
      )
      .eq("type", 1)
      .not("last_arrived", "is", null),
    supabase.from("inventory").select("product_id, qty_on_hand"),
    supabase
      .from("product_arrival_spans")
      .select("id, product_id, arrived_on, stock_level, next_arrived_on, on_hand_before")
      .order("arrived_on", { ascending: false }),
    supabase
      .from("cutting_order_products")
      .select(
        "cutting_order_id, product_id, status, bulk_order_qty, cutting_orders ( order_num, arrival_date, date_submitted, status )",
      )
      .eq("status", true),
    supabase
      .from("customer_order_products")
      .select("customer_order_id, product_id, status, customer_orders ( status )")
      .in("status", ["pending", "back_order"]),
    supabase.from("customer_order_cells").select("customer_order_id, product_id, qty, qty_shipped"),
    supabase.from("seasons").select("id, year, start_season, is_combo, season"),
  ]);
  for (const res of [productsRes, inventoryRes, spansRes, cuttingRes, orderLinesRes, orderCellsRes, seasonsRes]) {
    if (res.error) throw new Error(res.error.message);
  }
  const products = productsRes.data;
  const inventory = inventoryRes.data;
  const spans = spansRes.data;

  const onHand = new Map<string, number>();
  for (const cell of inventory ?? []) {
    onHand.set(cell.product_id, (onHand.get(cell.product_id) ?? 0) + (cell.qty_on_hand ?? 0));
  }

  // In cutting: what a submitted, open cutting still owes for a product that is open on it.
  const cuttingLines = (cuttingRes.data ?? [])
    .map((line) => ({ line, order: one<CuttingEmbed>(line.cutting_orders) }))
    .filter(
      ({ line, order }) =>
        cuttingStatusOpen(line.status) &&
        order != null &&
        cuttingStatusOpen(order.status) &&
        order.date_submitted != null,
    );
  const cuttingIds = [...new Set(cuttingLines.map(({ line }) => line.cutting_order_id as string))];
  const sizedRes = cuttingIds.length
    ? await supabase
        .from("cutting_quantities")
        .select("cutting_order_id, product_id, qty_ordered, qty_received")
        .in("cutting_order_id", cuttingIds)
    : { data: [], error: null };
  if (sizedRes.error) throw new Error(sizedRes.error.message);
  const sized = new Map<string, { ordered: number; coming: number }>();
  for (const cell of sizedRes.data ?? []) {
    const key = `${cell.cutting_order_id}:${cell.product_id}`;
    const total = sized.get(key) ?? { ordered: 0, coming: 0 };
    const ordered = Number(cell.qty_ordered ?? 0);
    total.ordered += ordered;
    total.coming += Math.max(0, ordered - Number(cell.qty_received ?? 0));
    sized.set(key, total);
  }
  const coming = new Map<string, Omit<ComingCutting, "counted">[]>();
  for (const { line, order } of cuttingLines) {
    const totals = sized.get(`${line.cutting_order_id}:${line.product_id}`);
    // A line with no size breakdown yet is still the bulk quantity sent to the factory.
    const qty = totals && totals.ordered > 0 ? totals.coming : Math.max(0, Number(line.bulk_order_qty ?? 0));
    if (qty <= 0) continue;
    const list = coming.get(line.product_id) ?? [];
    list.push({
      order_num: Number(order!.order_num ?? 0),
      arrives: order!.arrival_date ? String(order!.arrival_date).slice(0, 10) : null,
      qty,
    });
    coming.set(line.product_id, list);
  }

  // On order: left to ship on lines that can still ship, on orders that are still open.
  const openLine = new Set(
    (orderLinesRes.data ?? [])
      .filter((line) => {
        const status = one<{ status: string }>(line.customer_orders)?.status;
        return status != null && status !== "complete" && status !== "canceled";
      })
      .map((line) => `${line.customer_order_id}:${line.product_id}`),
  );
  const onOrder = new Map<string, number>();
  for (const cell of orderCellsRes.data ?? []) {
    if (!openLine.has(`${cell.customer_order_id}:${cell.product_id}`)) continue;
    const left = Math.max(0, Number(cell.qty ?? 0) - Number(cell.qty_shipped ?? 0));
    if (left) onOrder.set(cell.product_id, (onOrder.get(cell.product_id) ?? 0) + left);
  }

  const periods = new Map<string, SalesPeriod[]>();
  for (const span of (spans ?? []) as SpanRow[]) {
    const gone = Math.max(0, span.stock_level - span.on_hand_before);
    const days = daysBetween(span.arrived_on, span.next_arrived_on);
    const list = periods.get(span.product_id) ?? [];
    list.push({
      id: span.id,
      arrived_on: span.arrived_on,
      next_arrived_on: span.next_arrived_on,
      stock_level: span.stock_level,
      on_hand_before: span.on_hand_before,
      gone,
      days,
      per_week: perWeek(gone, days),
    });
    periods.set(span.product_id, list);
  }

  const rows: SalesProduct[] = ((products ?? []) as ProductRow[])
    .filter((product) => product.last_arrived && product.stock_level != null)
    .map((product) => {
      const lot = Array.isArray(product.lots) ? product.lots[0] : product.lots;
      const brand = Array.isArray(lot?.brands) ? lot.brands[0] : lot?.brands;
      const model = Array.isArray(product.models) ? product.models[0] : product.models;
      const item = Array.isArray(model?.items) ? model.items[0] : model?.items;
      const collection = Array.isArray(product.collections) ? product.collections[0] : product.collections;
      const hand = onHand.get(product.id) ?? 0;
      const level = product.stock_level ?? 0;
      const gone = Math.max(0, level - hand);
      const days = daysBetween(product.last_arrived!, today);
      const plan = reorderPlan({
        sold: gone,
        days,
        onHand: hand,
        cuttings: coming.get(product.id) ?? [],
        today,
        parameters,
      });
      return {
        id: product.id,
        name: product.name?.trim() || "Product",
        brand_id: lot?.brand_id ?? "",
        brand: brand?.name ?? "",
        lot_no: lot?.lot_no?.trim() || "",
        article: lot?.article?.trim() || "",
        color_num: lot?.color_num == null ? "" : String(lot.color_num).trim(),
        item_id: model?.item_id ?? "",
        item: item?.name?.trim() || "",
        model_id: model?.id ?? "",
        model: model?.name?.trim() || "",
        collection_id: product.collection_id ?? "",
        collection: collection?.name?.trim() || "",
        availability: product.availability?.trim() || "",
        is_active: Boolean(product.is_active),
        last_arrived: product.last_arrived!,
        stock_level: level,
        on_hand: hand,
        gone,
        days,
        per_week: perWeek(gone, days),
        in_cutting: plan.cuttings.reduce((sum, cutting) => sum + cutting.qty, 0),
        cuttings: plan.cuttings,
        arrives: plan.arrives,
        arrives_late: plan.arrives_late,
        on_order: onOrder.get(product.id) ?? 0,
        coverage: plan.coverage,
        reorder_on: plan.reorder_on,
        reorder_due: plan.reorder_due,
        open_to_buy: plan.open_to_buy,
        periods: periods.get(product.id) ?? [],
      };
    })
    .sort(byCatalog);

  return (
    <SalesAnalysisWorkspace
      rows={rows}
      parameters={parameters}
      catalog={catalog}
      seasons={asSeasonRows(seasonsRes.data ?? [])}
    />
  );
}
