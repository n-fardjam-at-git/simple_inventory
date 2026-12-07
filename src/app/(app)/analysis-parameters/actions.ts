"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { ANALYSIS_PARAMETER_MAX } from "@/lib/sales-analysis";

function revalidateParameters() {
  revalidatePath("/analysis-parameters");
  revalidatePath("/sales-analysis");
}

export async function updateAnalysisParameter(key: string, value: number) {
  const supabase = await createClient();
  const { data: row, error: readError } = await supabase
    .from("analysis_parameters")
    .select("min_value")
    .eq("key", key)
    .maybeSingle();
  if (readError) return readError.message;
  if (!row) return "That parameter is no longer there.";
  const least = Number(row.min_value ?? 0);
  if (!Number.isInteger(value) || value < least || value > ANALYSIS_PARAMETER_MAX) {
    return `Enter whole days from ${least} to ${ANALYSIS_PARAMETER_MAX}.`;
  }
  const { error } = await supabase.from("analysis_parameters").update({ value }).eq("key", key);
  if (error) return error.message;
  revalidateParameters();
}

export async function resetAnalysisParameters() {
  const supabase = await createClient();
  const { error } = await supabase.rpc("reset_analysis_parameters");
  if (error) return error.message;
  revalidateParameters();
}
