import { createClient } from "@/lib/supabase/server";
import { DEFAULT_REORDER, type ReorderParameters } from "@/lib/sales-analysis";

export type AnalysisParameter = {
  key: string;
  label: string;
  description: string;
  value: number;
  default_value: number;
  min_value: number;
};

/** The catalog rows, or null when the table is not there yet (migration 0085). */
export async function loadAnalysisParameters(): Promise<AnalysisParameter[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("analysis_parameters")
    .select("key, label, description, value, default_value, min_value")
    .order("sort_order");
  if (error) return null;
  return (data ?? []).map((row) => ({
    key: row.key,
    label: row.label,
    description: row.description ?? "",
    value: Number(row.value),
    default_value: Number(row.default_value),
    min_value: Number(row.min_value ?? 0),
  }));
}

/** The reorder days in use. A missing table or row falls back to the built-in default. */
export function reorderParameters(rows: AnalysisParameter[] | null): ReorderParameters {
  const list = rows ?? [];
  const value = (key: string, fallback: number) =>
    list.find((row) => row.key === key)?.value ?? fallback;
  return {
    leadDays: value("lead_days", DEFAULT_REORDER.leadDays),
    bufferDays: value("buffer_days", DEFAULT_REORDER.bufferDays),
    buyDays: value("buy_days", DEFAULT_REORDER.buyDays),
  };
}

export async function loadReorderParameters(): Promise<ReorderParameters> {
  return reorderParameters(await loadAnalysisParameters());
}
