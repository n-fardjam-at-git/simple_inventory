import { PRODUCT_TYPE } from "@/lib/product-type";
import type { OrderTotals } from "@/lib/order-summary";

function money(n: number) {
  return Math.round(n * 100) / 100;
}

/** A stored date, as MM/DD/YYYY. A blank date is a dash. */
export function invoiceDate(iso: string | null) {
  if (!iso) return "—";
  const [year, month, day] = iso.slice(0, 10).split("-");
  if (!year || !month || !day) return "—";
  return `${month}/${day}/${year}`;
}

export type InvoiceOrder = { order_no: number; po_no: string | null };

/** One source quantity before products that share a price are folded together. */
export type InvoiceSource = {
  product_id: string;
  type: number;
  name: string;
  brand: string | null;
  item: string | null;
  qty: number;
  /** Full unit price. Freight uses the shipment cost. */
  price: number;
  /** Size extra, when the shipment price is still the order line price plus that extra. */
  extra: number;
  /** Set on a percent surcharge until the dollar price is filled in. */
  rate?: number | null;
};

export type InvoiceRow = {
  type: number;
  name: string;
  brand: string | null;
  item: string | null;
  /** A size extra. The description ends with Large size. */
  large: boolean;
  qty: number;
  price: number;
  extended: number;
};

/** The summary invoice for one shipment. Quantities are what is on the shipment. */
export type ShipmentInvoiceReport = {
  shipment_no: number;
  company: string;
  customer: string;
  terms: string | null;
  shipping_method: string | null;
  date_shipped: string | null;
  sage_invoice_no: string | null;
  ship_to: string[];
  bill_to: string[];
  orders: InvoiceOrder[];
  rows: InvoiceRow[];
  summary: OrderTotals;
};

/** Name, brand, and item, with Large size when this price includes a size extra. */
export function invoiceDescription(row: Pick<InvoiceRow, "name" | "brand" | "item" | "large">) {
  const text = [row.name, row.brand, row.item].filter(Boolean).join(" · ");
  return row.large ? `${text} Large size` : text;
}

function itemOrder(item: string | null) {
  const name = item?.trim() || "";
  return name || "\uffff";
}

/**
 * Folds the shipment into one row per product and price. A size extra stays on
 * its own row even when the dollars match a plain price. Charges follow, by type.
 */
export function buildInvoiceRows(sources: InvoiceSource[]): InvoiceRow[] {
  const buckets = new Map<string, InvoiceRow>();
  for (const source of sources) {
    if (!(source.qty > 0)) continue;
    const price = money(source.price);
    const merchandise = source.type === PRODUCT_TYPE.merchandise;
    const large = merchandise && source.extra > 0;
    const key = `${source.product_id}|${Math.round(price * 100)}|${large ? "L" : source.type}`;
    const row = buckets.get(key);
    if (row) {
      row.qty += source.qty;
    } else {
      buckets.set(key, {
        type: source.type,
        name: source.name,
        brand: merchandise ? source.brand : null,
        item: merchandise ? source.item : null,
        large,
        qty: source.qty,
        price,
        extended: 0,
      });
    }
  }
  for (const row of buckets.values()) {
    row.extended = money(row.qty * row.price);
  }
  const rows = [...buckets.values()];
  const merchandise = rows
    .filter((row) => row.type === PRODUCT_TYPE.merchandise)
    .sort(
      (a, b) =>
        itemOrder(a.item).localeCompare(itemOrder(b.item), "en", { sensitivity: "base" }) ||
        a.name.localeCompare(b.name, "en", { sensitivity: "base" }) ||
        a.price - b.price ||
        Number(a.large) - Number(b.large),
    );
  const charges = rows
    .filter((row) => row.type !== PRODUCT_TYPE.merchandise)
    .sort(
      (a, b) =>
        a.type - b.type ||
        a.name.localeCompare(b.name, "en", { sensitivity: "base" }) ||
        a.price - b.price,
    );
  return [...merchandise, ...charges];
}
