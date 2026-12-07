import type { ComingCutting } from "@/lib/sales-analysis";

export type SalesPeriod = {
  id: string;
  arrived_on: string;
  next_arrived_on: string;
  stock_level: number;
  on_hand_before: number;
  gone: number;
  days: number;
  per_week: number | null;
};

export type SalesProduct = {
  id: string;
  name: string;
  brand_id: string;
  brand: string;
  lot_no: string;
  article: string;
  /** The lot color number. */
  color_num: string;
  item_id: string;
  item: string;
  model_id: string;
  model: string;
  collection_id: string;
  collection: string;
  /** Instock, a season name, or blank. */
  availability: string;
  is_active: boolean;
  last_arrived: string;
  /** Qty then: stock right after the last arrival. */
  stock_level: number;
  /** Qty now. */
  on_hand: number;
  /** Sold: qty then minus qty now, never below zero. */
  gone: number;
  days: number;
  per_week: number | null;
  /** Units still to come on submitted, open cuttings. */
  in_cutting: number;
  cuttings: ComingCutting[];
  /** The soonest dated cutting, red when it arrives too late to count. */
  arrives: string | null;
  arrives_late: boolean;
  /** Left to ship on open customer orders. Shown only. */
  on_order: number;
  coverage: number | null;
  reorder_on: string | null;
  reorder_due: boolean;
  open_to_buy: number | null;
  periods: SalesPeriod[];
};
