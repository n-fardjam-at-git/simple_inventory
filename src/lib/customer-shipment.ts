/** A shipment can still be changed while it is in one of these. */
export const SHIPMENT_OPEN_STATUS = ["pending", "picking", "picked", "boxed_ready"] as const;

export const SHIPMENT_STATUS = [...SHIPMENT_OPEN_STATUS, "shipped", "canceled"] as const;

/** Accounting shipments opens in this status order. Ties keep the newest shipment first. */
export const ACCOUNTING_STATUS_SORT = [
  "boxed_ready",
  "picked",
  "picking",
  "pending",
  "shipped",
  "canceled",
] as const;

export function accountingStatusRank(status: string) {
  const rank = ACCOUNTING_STATUS_SORT.indexOf(status as (typeof ACCOUNTING_STATUS_SORT)[number]);
  return rank === -1 ? ACCOUNTING_STATUS_SORT.length : rank;
}

/** An order can go on a shipment while it is in one of these. */
export const SHIPPABLE_ORDER_STATUS = ["approved", "picking", "back_order"] as const;

const LABELS: Record<string, string> = {
  pending: "Pending",
  picking: "Picking",
  picked: "Picked",
  boxed_ready: "Boxed & Ready",
  shipped: "Shipped",
  canceled: "Canceled",
};

export function shipmentStatusLabel(status: string | null | undefined) {
  if (!status) return "";
  return LABELS[status] ?? status;
}

export function isOpenShipment(status: string | null | undefined) {
  return SHIPMENT_OPEN_STATUS.includes(status as (typeof SHIPMENT_OPEN_STATUS)[number]);
}

/** Picked, Boxed & Ready, or Shipped. Canceled has not stayed past picking. */
export function passedPicking(status: string | null | undefined) {
  return status === "picked" || status === "boxed_ready" || status === "shipped";
}
