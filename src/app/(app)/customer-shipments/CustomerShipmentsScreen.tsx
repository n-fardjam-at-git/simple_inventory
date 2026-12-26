import { createClient } from "@/lib/supabase/server";
import {
  canShipCustomerShipment,
  dutyAllows,
  enforceDuty,
  requireAccountingShipments,
  requireRoles,
} from "@/lib/auth";
import { titleFrom } from "@/lib/staff-name";
import type { MatrixDrop, MatrixSize } from "@/components/matrix/QtyMatrix";
import { SHIPPABLE_ORDER_STATUS } from "@/lib/customer-shipment";
import { formatPercent } from "@/lib/order-summary";
import { PRODUCT_TYPE, productTypeLabel } from "@/lib/product-type";
import { CustomerShipmentsWorkspace } from "./CustomerShipmentsWorkspace";
import type { CustomerShipmentRow } from "./CustomerShipmentsTable";
import type { ShipmentCell, ShipmentLine } from "./ShipmentProductsPanel";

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

export async function CustomerShipmentsScreen({
  focusShipmentId,
  accounting = false,
}: {
  /** From the pick list: the shipment to select. */
  focusShipmentId?: string;
  /** Accounting shipments: packing list, invoice, and Ship when Boxed & Ready. No other writes. */
  accounting?: boolean;
}) {
  const profile = accounting
    ? await requireAccountingShipments()
    : await requireRoles(["admin", "warehouse", "sales_rep"]);
  if (!accounting) enforceDuty(profile, "shipping");
  const canWrite = !accounting && dutyAllows(profile, "shipping", "edit");
  const canShip = accounting && (await canShipCustomerShipment(profile));
  const canPurge = accounting && profile.role === "admin";
  const supabase = await createClient();

  const [{ data: shipments }, { data: priorities }, { data: lineRows }] = await Promise.all([
    supabase
      .from("customer_shipments")
      .select(
        "*, customers ( account_no, company_name, account_number ), shipment_priorities ( name, sort_order )",
      )
      .order("shipment_no", { ascending: false }),
    supabase.from("shipment_priorities").select("id, name, sort_order").order("sort_order"),
    supabase
      .from("customer_shipment_products")
      .select(
        "id, customer_shipment_id, product_id, qty, price, charge_rate, products ( type, name, models ( name, items ( name ) ) ), customer_orders ( order_no, cancel_date ), customer_shipment_cells ( size_id, drop_id, qty, price )",
      ),
  ]);

  const peopleIds = [
    ...new Set(
      (shipments ?? [])
        .flatMap((shipment) => [
          shipment.sales_rep_id,
          shipment.picker_id,
          shipment.created_by,
          shipment.updated_by,
        ])
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const productIds = [...new Set((lineRows ?? []).map((line) => line.product_id))];

  const [{ data: people }, { data: sizeRows }, { data: dropRows }] = await Promise.all([
    peopleIds.length
      ? supabase.from("profiles").select("id, display_name, profile_titles ( staff_titles ( name ) )").in("id", peopleIds)
      : Promise.resolve({ data: [] as { id: string; display_name: string | null; profile_titles: unknown }[] }),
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
  const personName = (id: string | null) =>
    (people ?? []).find((person) => person.id === id)?.display_name?.trim() || null;
  const pickerName = (id: string | null) => {
    const person = (people ?? []).find((row) => row.id === id);
    const name = person?.display_name?.trim();
    return name || null;
  };

  const loadLookups = canWrite || canShip;
  const [{ data: customers }, { data: pickers }, { data: orders }, { data: charges }] = loadLookups
    ? await Promise.all([
        supabase
          .from("customers")
          .select("id, account_no, company_name, account_number")
          .eq("is_active", true)
          .order("company_name"),
        supabase
          .from("profiles")
          .select("id, display_name, role, shipping, profile_titles ( staff_titles ( name ) )")
          .in("role", ["admin", "warehouse"])
          .order("display_name"),
        supabase
          .from("customer_orders")
          .select("id, order_no, po_no, customer_id")
          .in("status", [...SHIPPABLE_ORDER_STATUS])
          .order("order_no"),
        supabase
          .from("products")
          .select("id, type, name")
          .in("type", [PRODUCT_TYPE.surcharge, PRODUCT_TYPE.freight])
          .eq("is_active", true)
          .order("type")
          .order("name"),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }];

  const [{ data: terms }, { data: methods }, { data: salesReps }] = canShip
    ? await Promise.all([
        supabase.from("payment_terms").select("term").order("term"),
        supabase.from("shipment_methods").select("id, shipper, method, is_active").order("sort_order"),
        supabase
          .from("profiles")
          .select("id, display_name")
          .eq("role", "sales_rep")
          .order("display_name"),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];

  const sizesByProduct = new Map<string, MatrixSize[]>();
  for (const row of sizeRows ?? []) {
    const size = one<MatrixSize>(row.size_chart_sizes);
    if (!size) continue;
    const list = sizesByProduct.get(row.product_id) ?? [];
    list.push(size);
    sizesByProduct.set(row.product_id, list);
  }
  const dropsByProduct = new Map<string, MatrixDrop[]>();
  for (const row of dropRows ?? []) {
    const drop = one<MatrixDrop>(row.size_chart_drops);
    if (!drop) continue;
    const list = dropsByProduct.get(row.product_id) ?? [];
    list.push(drop);
    dropsByProduct.set(row.product_id, list);
  }

  const ordersByShipment = new Map<string, Set<number>>();
  const deliverByShipment = new Map<string, string>();
  const lines: ShipmentLine[] = (lineRows ?? []).map((line) => {
    const product = one<{ type: number | null; name: string | null; models: unknown }>(line.products);
    const model = one<{ name: string | null; items: unknown }>(product?.models ?? null);
    const item = one<{ name: string | null }>(model?.items ?? null);
    const type = product?.type ?? PRODUCT_TYPE.merchandise;
    const merchandise = type === PRODUCT_TYPE.merchandise;
    const order = one<{ order_no: number; cancel_date: string | null }>(line.customer_orders);
    const orderNo = order?.order_no ?? null;
    const deliverBy = order?.cancel_date ? String(order.cancel_date).slice(0, 10) : "";
    if (deliverBy) {
      const current = deliverByShipment.get(line.customer_shipment_id);
      if (!current || deliverBy < current) deliverByShipment.set(line.customer_shipment_id, deliverBy);
    }
    if (orderNo != null) {
      const set = ordersByShipment.get(line.customer_shipment_id) ?? new Set<number>();
      set.add(orderNo);
      ordersByShipment.set(line.customer_shipment_id, set);
    }
    const cells: ShipmentCell[] = (
      (line.customer_shipment_cells ?? []) as {
        size_id: string;
        drop_id: string;
        qty: number | null;
        price: number | null;
      }[]
    ).map((cell) => ({
      size_id: cell.size_id,
      drop_id: cell.drop_id,
      qty: Number(cell.qty ?? 0),
      price: Number(cell.price ?? 0),
    }));
    // The grid shows only the sizes and drops that were left to ship on the order.
    const sizeIds = new Set(cells.map((cell) => cell.size_id));
    const dropIds = new Set(cells.map((cell) => cell.drop_id));
    return {
      id: line.id,
      customer_shipment_id: line.customer_shipment_id,
      order_no: orderNo,
      product_id: line.product_id,
      type,
      label:
        product?.name?.trim() || (merchandise ? model?.name?.trim() || "Product" : productTypeLabel(type)),
      item_name: merchandise ? item?.name?.trim() || "Item" : null,
      qty: Number(line.qty ?? 0),
      price: Number(line.price ?? 0),
      charge_rate: line.charge_rate == null ? null : Number(line.charge_rate),
      sizes: (sizesByProduct.get(line.product_id) ?? []).filter((size) => sizeIds.has(size.id)),
      drops: (dropsByProduct.get(line.product_id) ?? []).filter((drop) => dropIds.has(drop.id)),
      cells,
    };
  });

  const rows: CustomerShipmentRow[] = (shipments ?? []).map((shipment) => {
    const customer = one<{
      account_no: number;
      company_name: string;
      account_number: string | null;
    }>(shipment.customers);
    const priority = one<{ name: string; sort_order: number }>(shipment.shipment_priorities);
    return {
      id: shipment.id,
      shipment_no: shipment.shipment_no,
      created_date: shipment.created_at ? String(shipment.created_at).slice(0, 10) : null,
      date_shipped: shipment.date_shipped ?? null,
      customer_id: shipment.customer_id,
      customer: customer?.company_name ?? "",
      account_no: customer?.account_no ?? null,
      account: customer?.account_number ?? null,
      status: shipment.status,
      orders: [...(ordersByShipment.get(shipment.id) ?? [])].sort((a, b) => a - b),
      priority_id: shipment.priority_id ?? null,
      priority: priority?.name ?? null,
      priority_sort: priority?.sort_order ?? null,
      deliver_by: deliverByShipment.get(shipment.id) ?? null,
      terms: shipment.terms ?? null,
      shipment_method_id: shipment.shipment_method_id ?? null,
      shipping_method: shipment.shipping_method ?? null,
      sales_rep_id: shipment.sales_rep_id ?? null,
      sales_rep: personName(shipment.sales_rep_id),
      picker_id: shipment.picker_id ?? null,
      picker: pickerName(shipment.picker_id),
      created_by: personName(shipment.created_by),
      updated_by: personName(shipment.updated_by),
      tracking_no: shipment.tracking_no ?? null,
      sage_invoice_no: shipment.sage_invoice_no ?? null,
      notes: shipment.notes ?? null,
      ship_to: addressLines(shipment as Record<string, unknown>, "ship"),
      bill_to: addressLines(shipment as Record<string, unknown>, "bill"),
    };
  });

  return (
    <div>
      <CustomerShipmentsWorkspace
        rows={rows}
        lines={lines}
        focusId={rows.some((row) => row.id === focusShipmentId) ? (focusShipmentId ?? null) : null}
        canWrite={canWrite}
        canShip={canShip}
        canPurge={canPurge}
        title={accounting ? "Accounting shipments" : "Customer shipments"}
        basePath={accounting ? "/accounting-shipments" : "/customer-shipments"}
        accounting={accounting}
        customers={customers ?? []}
        priorities={(priorities ?? []).map((priority) => ({
          id: priority.id,
          name: priority.name,
        }))}
        pickers={(pickers ?? [])
          .filter((person) => person.role === "admin" || person.shipping === "view" || person.shipping === "edit")
          .map((person) => ({
            id: person.id,
            label: person.display_name?.trim() || "Staff",
            title: titleFrom(person.profile_titles),
          }))}
        orders={(orders ?? []).map((order) => ({
          id: order.id,
          customer_id: order.customer_id,
          label: order.po_no
            ? `Order No ${order.order_no} · PO ${order.po_no}`
            : `Order No ${order.order_no}`,
        }))}
        charges={(charges ?? []).map((product) => ({
          id: product.id,
          label: product.name?.trim() || productTypeLabel(product.type),
        }))}
        terms={(terms ?? []).map((row) => row.term)}
        methods={(methods ?? []).map((method) => ({
          id: method.id,
          label: method.shipper ? `${method.shipper} · ${method.method}` : method.method,
          active: method.is_active !== false,
        }))}
        salesReps={(salesReps ?? []).map((person) => ({
          id: person.id,
          label: person.display_name?.trim() || "Sales rep",
        }))}
      />
    </div>
  );
}
