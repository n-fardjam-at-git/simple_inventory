/** Whole days from one date to a later date. Both values are `yyyy-mm-dd`. */
export function daysBetween(from: string, to: string) {
  const start = Date.parse(`${from.slice(0, 10)}T00:00:00Z`);
  const end = Date.parse(`${to.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.round((end - start) / 86_400_000);
}

/** Units per week across that span. A same-day span has no rate. */
export function perWeek(gone: number, days: number) {
  if (days <= 0) return null;
  return Math.round((gone / days) * 7 * 10) / 10;
}

function byText(a: string, b: string) {
  return a.localeCompare(b, "en", { sensitivity: "base" });
}

/** Brand, article, color number, item, model, then the product name. */
export function byCatalog<
  T extends {
    brand: string;
    article: string;
    color_num: string;
    item: string;
    model: string;
    name: string;
  },
>(a: T, b: T) {
  return (
    byText(a.brand, b.brand) ||
    byText(a.article, b.article) ||
    a.color_num.localeCompare(b.color_num, "en", { numeric: true, sensitivity: "base" }) ||
    byText(a.item, b.item) ||
    byText(a.model, b.model) ||
    byText(a.name, b.name)
  );
}

/**
 * Keeps one lot number together. Lots follow `compare`, and so do the products
 * inside a lot. `lotStarts` is the first product of each lot after the first,
 * where the table draws a blank row.
 */
export function groupByLot<T extends { id: string; lot_no: string }>(
  rows: T[],
  compare: (a: T, b: T) => number,
) {
  const buckets = new Map<string, T[]>();
  for (const row of rows) {
    const key = row.lot_no || "";
    const list = buckets.get(key);
    if (list) list.push(row);
    else buckets.set(key, [row]);
  }
  const groups = [...buckets.values()];
  for (const group of groups) group.sort(compare);
  groups.sort((a, b) => compare(a[0], b[0]) || a[0].id.localeCompare(b[0].id));
  const lotStarts = new Set<string>();
  const flat: T[] = [];
  groups.forEach((group, index) => {
    if (index > 0) lotStarts.add(group[0].id);
    flat.push(...group);
  });
  return { rows: flat, lotStarts };
}

/** Fastest weekly rate first. A product with no rate sorts last. */
export function byWeeklyRate<T extends { per_week: number | null; name: string }>(a: T, b: T) {
  if (a.per_week == null && b.per_week == null) return byText(a.name, b.name);
  if (a.per_week == null) return 1;
  if (b.per_week == null) return -1;
  return b.per_week - a.per_week || byText(a.name, b.name);
}

export function formatRate(rate: number | null) {
  if (rate == null) return "—";
  return Number.isInteger(rate) ? String(rate) : rate.toFixed(1);
}

/** Days used by the reorder columns. Kept in `analysis_parameters` (Settings). */
export type ReorderParameters = {
  /** From placing a cutting to the goods arriving. */
  leadDays: number;
  /** Stock should not fall below this many days of sales. */
  bufferDays: number;
  /** A new buy covers this many days of sales. */
  buyDays: number;
};

/** Used until the `analysis_parameters` table is there. The same numbers as its defaults. */
export const DEFAULT_REORDER: ReorderParameters = { leadDays: 90, bufferDays: 21, buyDays: 110 };

/** The most days a parameter can hold. Each row has its own least (`min_value`). */
export const ANALYSIS_PARAMETER_MAX = 365;

export function addDays(date: string, days: number) {
  const next = new Date(Date.parse(`${date.slice(0, 10)}T00:00:00Z`) + days * 86_400_000);
  return next.toISOString().slice(0, 10);
}

/** One open cutting's units still to come for a product. */
export type ComingCutting = {
  order_num: number;
  /** `yyyy-mm-dd`, or null when the cutting has no arrival date. */
  arrives: string | null;
  qty: number;
  /** Set by `reorderPlan`: this cutting arrives in time and is in the coverage. */
  counted: boolean;
};

export type ReorderPlan = {
  cuttings: ComingCutting[];
  /** Days until stock falls to the buffer. Null when nothing sold. */
  coverage: number | null;
  reorder_on: string | null;
  /** The reorder date is today or earlier. */
  reorder_due: boolean;
  open_to_buy: number | null;
  /** The soonest dated cutting. */
  arrives: string | null;
  /** That cutting arrives after stock reaches the buffer, so it is left out. */
  arrives_late: boolean;
};

/**
 * Coverage is the days until stock falls to the buffer at the sold rate. A cutting
 * is counted only when it arrives on or before that day. A passed arrival date counts
 * as today. A cutting with no date is left out. The reorder date is that day minus
 * the lead time. Open to buy is the buy days at the same rate.
 */
export function reorderPlan(input: {
  sold: number;
  days: number;
  onHand: number;
  cuttings: Omit<ComingCutting, "counted">[];
  today: string;
  parameters: ReorderParameters;
}): ReorderPlan {
  const { leadDays, bufferDays, buyDays } = input.parameters;
  const cuttings: ComingCutting[] = input.cuttings
    .filter((cutting) => cutting.qty > 0)
    .map((cutting) => ({ ...cutting, counted: false }))
    .sort((a, b) => {
      if (a.arrives && b.arrives) return a.arrives.localeCompare(b.arrives) || a.order_num - b.order_num;
      if (a.arrives) return -1;
      if (b.arrives) return 1;
      return a.order_num - b.order_num;
    });
  const dated = cuttings.filter((cutting) => cutting.arrives);
  const arrives = dated[0]?.arrives ?? null;
  if (input.days <= 0 || input.sold <= 0) {
    return {
      cuttings,
      coverage: null,
      reorder_on: null,
      reorder_due: false,
      open_to_buy: null,
      arrives,
      arrives_late: false,
    };
  }

  const daily = input.sold / input.days;
  let stock = input.onHand;
  let cover = stock / daily - bufferDays;
  for (const cutting of dated) {
    const wait = Math.max(0, daysBetween(input.today, cutting.arrives!));
    if (wait > Math.max(0, cover)) break;
    cutting.counted = true;
    stock += cutting.qty;
    cover = stock / daily - bufferDays;
  }
  const coverage = Math.floor(cover);
  const wait = coverage - leadDays;
  return {
    cuttings,
    coverage,
    reorder_on: addDays(input.today, wait),
    reorder_due: wait <= 0,
    open_to_buy: Math.ceil(daily * buyDays),
    arrives,
    arrives_late: dated.length > 0 && !dated[0].counted,
  };
}

export function formatPercentSold(sold: number, then: number) {
  if (then <= 0) return "—";
  return `${Math.round((sold / then) * 100)}%`;
}

export function todayISO() {
  const d = new Date();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
}
