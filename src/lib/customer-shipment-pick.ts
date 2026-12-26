import { createClient } from "@/lib/supabase/server";
import { titleFrom, withTitle } from "@/lib/staff-name";
import { getCompanyName } from "@/lib/company";
import { isNoDropAxis } from "@/lib/size-code";
import { PRODUCT_TYPE } from "@/lib/product-type";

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

export type PickSize = { id: string; code: string; sort_order: number };
export type PickDrop = { id: string; code: string; sort_order: number };
export type PickCell = { size_id: string; drop_id: string; qty: number };

/** One merchandise line on the pick sheet. Charges are left off. */
export type ShipmentPickLine = {
  id: string;
  order_no: number | null;
  name: string;
  /** Lot brand. Blank is null. */
  brand: string | null;
  /** Lot color name. Blank is null. */
  color: string | null;
  /** Warehouse aisle or note. Blank is null. */
  location: string | null;
  /** Item of the model, for the summary. A blank name is —. */
  item: string;
  sizes: PickSize[];
  drops: PickDrop[];
  hide_drop: boolean;
  cells: PickCell[];
  total: number;
};

export type ShipmentPickReport = {
  shipment_no: number;
  company: string;
  customer: string;
  /** The picker named on the shipment. */
  picker: string | null;
  /** Picking priority. Blank until the shipment has one. */
  priority: string | null;
  ship_to: string[];
  bill_to: string[];
  lines: ShipmentPickLine[];
  items: { item: string; qty: number }[];
  total: number;
};

const NO_ITEM = "—";

/**
 * The pick sheet for one customer shipment: merchandise only, quantities to pick,
 * and a piece count by item. Sorted by location, then product name, then order number.
 * A blank location sorts last.
 */
export async function loadShipmentPick(shipmentId: string): Promise<ShipmentPickReport | null> {
  const supabase = await createClient();
  const { data: shipment } = await supabase
    .from("customer_shipments")
    .select("*, customers ( company_name ), shipment_priorities ( name )")
    .eq("id", shipmentId)
    .maybeSingle();
  if (!shipment) return null;

  const { data: lineRows } = await supabase
    .from("customer_shipment_products")
    .select(
      "id, product_id, products ( type, name, location, lots ( brands ( name ), colors ( name ) ), models ( name, items ( name ) ) ), customer_orders ( order_no ), customer_shipment_cells ( size_id, drop_id, qty )",
    )
    .eq("customer_shipment_id", shipmentId);

  const merchandise = (lineRows ?? []).flatMap((line) => {
    const product = one<{
      type: number | null;
      name: string | null;
      location: string | null;
      lots: unknown;
      models: unknown;
    }>(line.products);
    if ((product?.type ?? PRODUCT_TYPE.merchandise) !== PRODUCT_TYPE.merchandise) return [];
    const lot = one<{ brands: unknown; colors: unknown }>(product?.lots ?? null);
    const model = one<{ name: string | null; items: unknown }>(product?.models ?? null);
    const itemName = one<{ name: string | null }>(model?.items ?? null)?.name?.trim() || NO_ITEM;
    const cells: PickCell[] = (
      (line.customer_shipment_cells ?? []) as {
        size_id: string;
        drop_id: string;
        qty: number | null;
      }[]
    ).map((cell) => ({
      size_id: cell.size_id,
      drop_id: cell.drop_id,
      qty: Number(cell.qty ?? 0),
    }));
    return [
      {
        id: line.id,
        product_id: line.product_id,
        order_no: one<{ order_no: number }>(line.customer_orders)?.order_no ?? null,
        name: product?.name?.trim() || model?.name?.trim() || "Product",
        brand: one<{ name: string | null }>(lot?.brands ?? null)?.name?.trim() || null,
        color: one<{ name: string | null }>(lot?.colors ?? null)?.name?.trim() || null,
        location: product?.location?.trim() || null,
        item: itemName,
        cells,
        total: cells.reduce((sum, cell) => sum + cell.qty, 0),
      },
    ];
  });

  const productIds = [...new Set(merchandise.map((line) => line.product_id))];
  const [{ data: sizeRows }, { data: dropRows }] = await Promise.all([
    productIds.length
      ? supabase
          .from("product_sizes")
          .select("product_id, size_chart_sizes ( id, code, sort_order )")
          .in("product_id", productIds)
      : Promise.resolve({ data: [] as { product_id: string; size_chart_sizes: unknown }[] }),
    productIds.length
      ? supabase
          .from("product_drops")
          .select("product_id, size_chart_drops ( id, code, sort_order )")
          .in("product_id", productIds)
      : Promise.resolve({ data: [] as { product_id: string; size_chart_drops: unknown }[] }),
  ]);

  const sizesByProduct = new Map<string, PickSize[]>();
  for (const row of sizeRows ?? []) {
    const size = one<PickSize>(row.size_chart_sizes);
    if (!size) continue;
    const list = sizesByProduct.get(row.product_id) ?? [];
    list.push(size);
    sizesByProduct.set(row.product_id, list);
  }
  const dropsByProduct = new Map<string, PickDrop[]>();
  for (const row of dropRows ?? []) {
    const drop = one<PickDrop>(row.size_chart_drops);
    if (!drop) continue;
    const list = dropsByProduct.get(row.product_id) ?? [];
    list.push(drop);
    dropsByProduct.set(row.product_id, list);
  }

  const lines: ShipmentPickLine[] = merchandise
    .map((line) => {
      const sizeIds = new Set(line.cells.map((cell) => cell.size_id));
      const usedDropIds = new Set(line.cells.filter((cell) => cell.qty > 0).map((cell) => cell.drop_id));
      const sizes = (sizesByProduct.get(line.product_id) ?? [])
        .filter((size) => sizeIds.has(size.id))
        .sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code));
      const drops = (dropsByProduct.get(line.product_id) ?? [])
        .filter((drop) => usedDropIds.has(drop.id))
        .sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code));
      return {
        id: line.id,
        order_no: line.order_no,
        name: line.name,
        brand: line.brand,
        color: line.color,
        location: line.location,
        item: line.item,
        sizes,
        drops,
        hide_drop: isNoDropAxis(drops),
        cells: line.cells,
        total: line.total,
      };
    })
    .sort(
      (a, b) =>
        (a.location ?? "\uffff").localeCompare(b.location ?? "\uffff", "en", { sensitivity: "base" }) ||
        a.name.localeCompare(b.name, "en", { sensitivity: "base" }) ||
        (a.order_no ?? 0) - (b.order_no ?? 0),
    );

  const qtyByItem = new Map<string, number>();
  for (const line of lines) {
    if (line.total <= 0) continue;
    qtyByItem.set(line.item, (qtyByItem.get(line.item) ?? 0) + line.total);
  }
  const items = [...qtyByItem.entries()]
    .map(([item, qty]) => ({ item, qty }))
    .sort(
      (a, b) =>
        (a.item === NO_ITEM ? 1 : 0) - (b.item === NO_ITEM ? 1 : 0) ||
        a.item.localeCompare(b.item, "en", { sensitivity: "base" }),
    );

  const pickerId = shipment.picker_id as string | null;
  const { data: picker } = pickerId
    ? await supabase.from("profiles").select("display_name, profile_titles ( staff_titles ( name ) )").eq("id", pickerId).maybeSingle()
    : { data: null };

  return {
    shipment_no: shipment.shipment_no as number,
    company: await getCompanyName(),
    customer: one<{ company_name: string }>(shipment.customers)?.company_name ?? "",
    picker: picker?.display_name?.trim()
      ? withTitle(picker.display_name.trim(), titleFrom(picker.profile_titles))
      : null,
    priority: one<{ name: string }>(shipment.shipment_priorities)?.name?.trim() || null,
    ship_to: addressLines(shipment as Record<string, unknown>, "ship"),
    bill_to: addressLines(shipment as Record<string, unknown>, "bill"),
    lines,
    items,
    total: items.reduce((sum, row) => sum + row.qty, 0),
  };
}
