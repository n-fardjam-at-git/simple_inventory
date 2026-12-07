import { createClient } from "@/lib/supabase/server";
import { getCompanyName } from "@/lib/company";
import { PRODUCT_TYPE } from "@/lib/product-type";
import { formatPercent, percentOf, summarizeOrder } from "@/lib/order-summary";
import {
  buildInvoiceRows,
  type InvoiceSource,
  type ShipmentInvoiceReport,
} from "@/lib/customer-shipment-invoice";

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

/**
 * One invoice for the shipment. Merchandise cells that share a product and a
 * full unit price are one row. A size extra is Large size and is not folded
 * into the plain price. Freight and surcharges follow. The total is `summarizeOrder`.
 */
export async function loadShipmentInvoice(
  shipmentId: string,
): Promise<ShipmentInvoiceReport | null> {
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
      "id, customer_order_id, product_id, qty, price, charge_rate, products ( name, type, lots ( brands ( name ) ), models ( name, items ( name ) ) ), customer_orders ( order_no, po_no ), customer_shipment_cells ( size_id, drop_id, qty, price )",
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

  type Named = { name: string | null };
  const sources: InvoiceSource[] = [];
  for (const line of lineRows ?? []) {
    const product = one<{
      name: string | null;
      type: number | null;
      lots: unknown;
      models: unknown;
    }>(line.products);
    const lot = one<{ brands: unknown }>(product?.lots ?? null);
    const model = one<{ name: string | null; items: unknown }>(product?.models ?? null);
    const item = one<Named>(model?.items ?? null);
    const type = product?.type ?? PRODUCT_TYPE.merchandise;
    const merchandise = type === PRODUCT_TYPE.merchandise;
    const name =
      product?.name?.trim() || model?.name?.trim() || (merchandise ? "Product" : "Charge");
    const brand = one<Named>(lot?.brands ?? null)?.name?.trim() || null;
    const itemName = item?.name?.trim() || null;
    const orderId = line.customer_order_id as string | null;

    if (merchandise) {
      const linePrice = orderId == null ? null : (orderPrice.get(`${orderId}:${line.product_id}`) ?? null);
      const cells = (line.customer_shipment_cells ?? []) as {
        size_id: string;
        drop_id: string;
        qty: number | null;
        price: number | null;
      }[];
      for (const cell of cells) {
        const qty = Number(cell.qty ?? 0);
        if (!(qty > 0)) continue;
        const price = Number(cell.price ?? 0);
        const extraKey = orderId
          ? orderExtra.get(`${orderId}:${line.product_id}:${cell.size_id}:${cell.drop_id}`)
          : undefined;
        const extra = extraKey ?? 0;
        const matched = linePrice != null && sameMoney(linePrice + extra, price);
        sources.push({
          product_id: line.product_id,
          type,
          name,
          brand,
          item: itemName,
          qty,
          price,
          extra: matched ? extra : 0,
        });
      }
    } else {
      const rate = line.charge_rate == null ? null : Number(line.charge_rate);
      const qty = type === PRODUCT_TYPE.freight ? 1 : Math.max(0, Number(line.qty ?? 0));
      if (rate == null && !(qty > 0)) continue;
      sources.push({
        product_id: line.product_id,
        type,
        name: rate == null ? name : `${name} (${formatPercent(rate)})`,
        brand: null,
        item: null,
        qty: rate == null ? qty : 1,
        price: rate == null ? Number(line.price ?? 0) : 0,
        extra: 0,
        rate,
      });
    }
  }

  const merchandise = sources
    .filter((source) => source.type === PRODUCT_TYPE.merchandise)
    .reduce((sum, source) => sum + source.qty * source.price, 0);
  for (const source of sources) {
    if (source.rate == null) continue;
    source.qty = 1;
    source.price = percentOf(source.rate, merchandise) ?? 0;
  }
  const rows = buildInvoiceRows(sources);
  const orders = new Map<number, string | null>();
  for (const line of lineRows ?? []) {
    const order = one<{ order_no: number; po_no: string | null }>(line.customer_orders);
    if (order) orders.set(order.order_no, order.po_no?.trim() || null);
  }

  const summary = summarizeOrder(
    rows.map((row) => ({
      type: row.type,
      status: "open",
      item: row.type === PRODUCT_TYPE.merchandise ? row.item : null,
      ordered: row.qty,
      extended: row.extended,
      shipped: 0,
      shipped_value: 0,
    })),
  );

  return {
    shipment_no: shipment.shipment_no as number,
    company: await getCompanyName(),
    customer: one<{ company_name: string }>(shipment.customers)?.company_name ?? "",
    terms: (shipment.terms as string | null)?.trim() || null,
    shipping_method: (shipment.shipping_method as string | null)?.trim() || null,
    date_shipped: (shipment.date_shipped as string | null) ?? null,
    sage_invoice_no: (shipment.sage_invoice_no as string | null)?.trim() || null,
    ship_to: addressLines(shipment as Record<string, unknown>, "ship"),
    bill_to: addressLines(shipment as Record<string, unknown>, "bill"),
    orders: [...orders.entries()]
      .map(([order_no, po_no]) => ({ order_no, po_no }))
      .sort((a, b) => a.order_no - b.order_no),
    rows,
    summary,
  };
}
