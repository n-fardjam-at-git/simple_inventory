import { PRODUCT_TYPE } from "@/lib/product-type";

/** One order line, reduced to what the summary adds up. */
export type SummaryLine = {
  type: number;
  status: string;
  /** Item of the merchandise model (Suits, Pants). Null counts under Other. */
  item: string | null;
  /** Merchandise units, surcharge quantity, or 1 for freight. */
  ordered: number;
  extended: number;
  shipped: number;
  shipped_value: number;
  /**
   * Surcharge rate as a fraction (0.0300 is 3%). Set, the extended dollars are
   * this rate times the open merchandise, and `extended` is ignored.
   */
  charge_rate?: number | null;
};

/** 3.25 typed on a form becomes 0.0325. Null when the percent is not 0 through 100. */
export function rateFromPercent(percent: number): number | null {
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) return null;
  return Math.round(percent * 100) / 10000;
}

/** 0.0325 stored on a line becomes 3.25 for the field. */
export function percentFromRate(rate: number): number {
  return Math.round(rate * 10000) / 100;
}

/** 0.0325 prints as 3.25%. */
export function formatPercent(rate: number): string {
  return `${percentFromRate(rate)}%`;
}

/** Rate times merchandise, rounded to cents. Null when there is no rate. */
export function percentOf(rate: number | null | undefined, merchandise: number): number | null {
  if (rate == null || !Number.isFinite(rate)) return null;
  return Math.round(rate * merchandise * 100) / 100;
}

/**
 * Fills a percent surcharge's extended from the open merchandise on the same
 * list. Dollar charges and canceled lines stay as they were.
 */
export function applyPercentCharges<
  T extends { type: number; status?: string; extended: number; charge_rate?: number | null },
>(lines: T[]): T[] {
  const merchandise = lines
    .filter((line) => line.type === PRODUCT_TYPE.merchandise && line.status !== "canceled")
    .reduce((sum, line) => sum + line.extended, 0);
  return lines.map((line) => {
    if (line.type !== PRODUCT_TYPE.surcharge || line.charge_rate == null || line.status === "canceled") {
      return line;
    }
    return { ...line, extended: percentOf(line.charge_rate, merchandise) ?? 0 };
  });
}

export type ItemTotal = { item: string; units: number; amount: number };

export type OrderTotals = {
  /** Open merchandise grouped by item, sorted by item name, Other last. */
  items: ItemTotal[];
  units: number;
  merchandise: number;
  surcharge: number;
  freight: number;
  shipped_qty: number;
  shipped_value: number;
  total: number;
};

/**
 * The one place the order summary is added up. The customer orders panel, the report,
 * and the PDF all use it. Canceled lines print or show with their status but are left out here.
 * A percent surcharge is the rate times the open merchandise, rounded to cents. Flat
 * surcharges and freight stay out of that base, so two percent lines do not stack.
 */
export function summarizeOrder(lines: SummaryLine[]): OrderTotals {
  const open = lines.filter((line) => line.status !== "canceled");
  const sum = (list: SummaryLine[], pick: (line: SummaryLine) => number) =>
    list.reduce((total, line) => total + pick(line), 0);

  const merch = open.filter((line) => line.type === PRODUCT_TYPE.merchandise);
  const merchandise = sum(merch, (line) => line.extended);
  const surcharge = sum(
    open.filter((line) => line.type === PRODUCT_TYPE.surcharge),
    (line) => percentOf(line.charge_rate, merchandise) ?? line.extended,
  );
  const freight = sum(
    open.filter((line) => line.type === PRODUCT_TYPE.freight),
    (line) => line.extended,
  );

  const byItem = new Map<string, ItemTotal>();
  for (const line of merch) {
    const key = line.item?.trim() || "Other";
    const row = byItem.get(key) ?? { item: key, units: 0, amount: 0 };
    row.units += line.ordered;
    row.amount += line.extended;
    byItem.set(key, row);
  }
  const items = [...byItem.values()].sort((a, b) => {
    if (a.item === "Other") return 1;
    if (b.item === "Other") return -1;
    return a.item.localeCompare(b.item, "en", { sensitivity: "base" });
  });

  return {
    items,
    units: sum(merch, (line) => line.ordered),
    merchandise,
    surcharge,
    freight,
    shipped_qty: sum(merch, (line) => line.shipped),
    shipped_value: sum(merch, (line) => line.shipped_value),
    total: merchandise + surcharge + freight,
  };
}
