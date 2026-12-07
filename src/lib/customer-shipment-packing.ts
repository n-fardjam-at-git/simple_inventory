import { createClient } from "@/lib/supabase/server";
import { getCompanyName } from "@/lib/company";
import { isNoDropAxis, visibleDrops } from "@/lib/size-code";
import { PRODUCT_TYPE } from "@/lib/product-type";
import { applyPercentCharges, summarizeOrder, type OrderTotals } from "@/lib/order-summary";

function one<T>(raw: unknown): T | null {
  return (Array.isArray(raw) ? raw[0] : raw) as T | null;
}

function addressLines(shipment: Record<string, unknown>, prefix: "ship" | "bill") {
  const text = (key: string) => {
    const value = shipment[`${prefix}_${key}`];
    return typeof value === "string" ? value.trim() : "";
  };
  const cityLine = [text("city"), [text("region"), text("postal_code")].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
  return [text("address_line1"), text("address_line2"), cityLine, text("country")].filter(Boolean);
}

function sameMoney(a: number, b: number) {
  return Math.abs(a - b) < 0.005;
}

export type PackingSize = { id: string; code: string; sort_order: number };
export type PackingDrop = { id: string; code: string; sort_order: number };

export type PackingCell = {
  size_id: string;
  drop_id: string;
  qty: number;
  /** Full unit price stored on the shipment. */
  price: number;
  /** Size extra, when the shipment price is still the order line price plus that extra. */
  extra: number;
};

export type PackingLine = {
  id: string;
  order_no: number | null;
  type: number;
  name: string;
  /** Line price on the bar. Null when the sizes on this shipment do not share one. */
  price: number | null;
  /** Surcharge quantity. Freight is 1. Merchandise is null. */
  qty: number | null;
  article: string | null;
  model: string | null;
  item: string | null;
  fabric: string | null;
  sizes: PackingSize[];
  drops: PackingDrop[];
  hide_drop: boolean;
  cells: PackingCell[];
  ordered: number;
  extended: number;
  /** Surcharge rate as a fraction. Null is a quantity × price charge. */
  charge_rate: number | null;
};

export type PackingOrder = { order_no: number; po_no: string | null };

/** The priced packing list for one shipment. Quantities are what is on the shipment. */
export type ShipmentPackingReport = {
  shipment_no: number;
  status: string;
  company: string;
  customer: string;
  terms: string | null;
  shipping_method: string | null;
  notes: string | null;
  ship_to: string[];
  bill_to: string[];
  orders: PackingOrder[];
  merchandise: PackingLine[];
  charges: PackingLine[];
  summary: OrderTotals;
};

/**
 * One packing list for the shipment, attached to box 1. Merchandise keeps the
 * shipment's full unit price. A size extra shows when that price is still the
 * order line price plus the extra. Freight and surcharges are the shipment's charges.
 */
export async function loadShipmentPacking(
  shipmentId: string,
): Promise<ShipmentPackingReport | null> {
  const supabase = await createClient();
  const { data: shipment } = await supabase
    .from("customer_shipments")
    .select("*, customers ( company_name )")
    .eq("id", shipmentId)
    .maybeSingle();
  if (!shipment) return null;

  const { data: lineRows } = await supabase
    .from("customer_shipment_products")
    .select(
      "id, customer_order_id, product_id, qty, price, charge_rate, products ( name, type, lots ( article, colors ( name ), patterns ( name ), contents ( name ) ), models ( name, items ( name ) ) ), customer_orders ( order_no, po_no ), customer_shipment_cells ( size_id, drop_id, qty, price )",
    )
    .eq("customer_shipment_id", shipmentId);

  const orderIds = [
    ...new Set(
      (lineRows ?? [])
        .map((line) => line.customer_order_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const { data: orderProducts } = orderIds.length
    ? await supabase
        .from("customer_order_products")
        .select("customer_order_id, product_id, price")
        .in("customer_order_id", orderIds)
    : { data: [] as { customer_order_id: string; product_id: string; price: number | null }[] };
  const { data: orderCells } = orderIds.length
    ? await supabase
        .from("customer_order_cells")
        .select("customer_order_id, product_id, size_id, drop_id, price")
        .in("customer_order_id", orderIds)
    : {
        data: [] as {
          customer_order_id: string;
          product_id: string;
          size_id: string;
          drop_id: string;
          price: number | null;
        }[],
      };

  const orderPrice = new Map<string, number>();
  for (const row of orderProducts ?? []) {
    orderPrice.set(`${row.customer_order_id}:${row.product_id}`, Number(row.price ?? 0));
  }
  const orderExtra = new Map<string, number>();
  for (const row of orderCells ?? []) {
    orderExtra.set(
      `${row.customer_order_id}:${row.product_id}:${row.size_id}:${row.drop_id}`,
      row.price == null ? 0 : Number(row.price),
    );
  }

  const productIds = [...new Set((lineRows ?? []).map((line) => line.product_id))];
  const { data: sizeRows } = productIds.length
    ? await supabase
        .from("product_sizes")
        .select("product_id, size_chart_sizes ( id, code, sort_order )")
        .in("product_id", productIds)
    : { data: [] as { product_id: string; size_chart_sizes: unknown }[] };
  const { data: dropRows } = productIds.length
    ? await supabase
        .from("product_drops")
        .select("product_id, size_chart_drops ( id, code, sort_order )")
        .in("product_id", productIds)
    : { data: [] as { product_id: string; size_chart_drops: unknown }[] };

  type Named = { name: string | null };
  const lines: PackingLine[] = applyPercentCharges((lineRows ?? []).map((line) => {
    const product = one<{
      name: string | null;
      type: number | null;
      lots: unknown;
      models: unknown;
    }>(line.products);
    const lot = one<{
      article: string | null;
      colors: unknown;
      patterns: unknown;
      contents: unknown;
    }>(product?.lots ?? null);
    const model = one<{ name: string | null; items: unknown }>(product?.models ?? null);
    const item = one<Named>(model?.items ?? null);
    const type = product?.type ?? PRODUCT_TYPE.merchandise;
    const merchandise = type === PRODUCT_TYPE.merchandise;
    const order = one<{ order_no: number; po_no: string | null }>(line.customer_orders);
    const orderId = line.customer_order_id as string | null;
    const linePrice = orderId == null ? null : orderPrice.get(`${orderId}:${line.product_id}`) ?? null;

    const sizes = (sizeRows ?? [])
      .filter((row) => row.product_id === line.product_id)
      .map((row) => one<PackingSize>(row.size_chart_sizes))
      .filter((size): size is PackingSize => Boolean(size))
      .sort((a, b) => a.sort_order - b.sort_order);
    const allDrops = (dropRows ?? [])
      .filter((row) => row.product_id === line.product_id)
      .map((row) => one<PackingDrop>(row.size_chart_drops))
      .filter((drop): drop is PackingDrop => Boolean(drop))
      .sort((a, b) => a.sort_order - b.sort_order);

    const rawCells = (
      (line.customer_shipment_cells ?? []) as {
        size_id: string;
        drop_id: string;
        qty: number | null;
        price: number | null;
      }[]
    )
      .map((cell) => {
        const qty = Number(cell.qty ?? 0);
        const price = Number(cell.price ?? 0);
        const extraKey = orderId
          ? orderExtra.get(`${orderId}:${line.product_id}:${cell.size_id}:${cell.drop_id}`)
          : undefined;
        const extra = extraKey ?? 0;
        const matched = linePrice != null && sameMoney(linePrice + extra, price);
        return { size_id: cell.size_id, drop_id: cell.drop_id, qty, price, extra: matched ? extra : 0, matched };
      })
      .filter((cell) => cell.qty > 0);

    const usedDrops = new Set(rawCells.map((cell) => cell.drop_id));
    const hide_drop = isNoDropAxis(allDrops);
    const drops = (hide_drop ? allDrops : visibleDrops(allDrops)).filter((drop) =>
      usedDrops.has(drop.id),
    );
    const allMatched = rawCells.length > 0 && rawCells.every((cell) => cell.matched);
    const uniform =
      rawCells.length > 0 && rawCells.every((cell) => sameMoney(cell.price, rawCells[0].price));
    const price = allMatched && linePrice != null ? linePrice : uniform ? rawCells[0].price : null;
    const cells: PackingCell[] = rawCells.map((cell) => ({
      size_id: cell.size_id,
      drop_id: cell.drop_id,
      qty: cell.qty,
      price: cell.price,
      extra: price != null && allMatched ? cell.extra : 0,
    }));

    const chargeQty = type === PRODUCT_TYPE.freight ? 1 : Math.max(0, Number(line.qty ?? 0));
    const ordered = merchandise ? cells.reduce((sum, cell) => sum + cell.qty, 0) : chargeQty;
    const extended = merchandise
      ? cells.reduce((sum, cell) => sum + cell.qty * cell.price, 0)
      : chargeQty * Number(line.price ?? 0);
    const fabric = [
      one<Named>(lot?.colors ?? null)?.name,
      one<Named>(lot?.patterns ?? null)?.name,
      one<Named>(lot?.contents ?? null)?.name,
    ]
      .map((part) => part?.trim() || "")
      .filter(Boolean)
      .join(" ");

    return {
      id: line.id as string,
      order_no: order?.order_no ?? null,
      type,
      name: product?.name?.trim() || model?.name?.trim() || (merchandise ? "Product" : "Charge"),
      price: merchandise ? price : Number(line.price ?? 0),
      qty: merchandise ? null : chargeQty,
      article: lot?.article?.trim() || null,
      model: model?.name?.trim() || null,
      item: item?.name?.trim() || null,
      fabric: fabric || null,
      sizes: merchandise ? sizes : [],
      drops: merchandise ? drops : [],
      hide_drop,
      cells: merchandise ? cells : [],
      ordered,
      extended,
      charge_rate: line.charge_rate == null ? null : Number(line.charge_rate),
    };
  }));

  const byOrderThenName = (a: PackingLine, b: PackingLine) =>
    (a.order_no ?? Number.MAX_SAFE_INTEGER) - (b.order_no ?? Number.MAX_SAFE_INTEGER) ||
    a.name.localeCompare(b.name, "en", { sensitivity: "base" });
  const merchandise = lines.filter((line) => line.type === PRODUCT_TYPE.merchandise).sort(byOrderThenName);
  const charges = lines
    .filter((line) => line.type !== PRODUCT_TYPE.merchandise)
    .sort((a, b) => a.type - b.type || byOrderThenName(a, b));

  const orders = new Map<number, string | null>();
  for (const line of lineRows ?? []) {
    const order = one<{ order_no: number; po_no: string | null }>(line.customer_orders);
    if (order) orders.set(order.order_no, order.po_no?.trim() || null);
  }

  const summary = summarizeOrder(
    lines.map((line) => ({
      type: line.type,
      status: "open",
      item: line.type === PRODUCT_TYPE.merchandise ? line.item : null,
      ordered: line.ordered,
      extended: line.extended,
      shipped: 0,
      shipped_value: 0,
      charge_rate: line.charge_rate,
    })),
  );

  return {
    shipment_no: shipment.shipment_no as number,
    status: shipment.status as string,
    company: await getCompanyName(),
    customer: one<{ company_name: string }>(shipment.customers)?.company_name ?? "",
    terms: (shipment.terms as string | null)?.trim() || null,
    shipping_method: (shipment.shipping_method as string | null)?.trim() || null,
    notes: (shipment.notes as string | null)?.trim() || null,
    ship_to: addressLines(shipment as Record<string, unknown>, "ship"),
    bill_to: addressLines(shipment as Record<string, unknown>, "bill"),
    orders: [...orders.entries()]
      .map(([order_no, po_no]) => ({ order_no, po_no }))
      .sort((a, b) => a.order_no - b.order_no),
    merchandise,
    charges,
    summary,
  };
}
