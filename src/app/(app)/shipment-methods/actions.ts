"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function revalidateMethods() {
  revalidatePath("/shipment-methods");
  revalidatePath("/customer-orders");
  revalidatePath("/draft-orders");
}

function text(value: string) {
  const trimmed = value.trim();
  return trimmed || null;
}

export async function addShipmentMethod(formData: FormData) {
  const method = String(formData.get("method") ?? "").trim();
  if (!method) return "Enter a method.";
  const priorityId = String(formData.get("priority_id") ?? "").trim();
  if (!UUID.test(priorityId)) return "Pick a priority.";
  const supabase = await createClient();
  const { data: last } = await supabase
    .from("shipment_methods")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await supabase.from("shipment_methods").insert({
    shipper: text(String(formData.get("shipper") ?? "")),
    method,
    priority_id: priorityId,
    is_active: formData.get("is_active") === "on",
    sort_order: (last?.sort_order ?? 0) + 1,
  });
  if (error?.code === "23505") return "That method already exists.";
  if (error?.code === "23503") return "Pick a priority.";
  if (error) return error.message;
  revalidateMethods();
}

export async function updateShipmentMethod(
  id: string,
  values: { shipper: string; method: string; priorityId: string; isActive: boolean },
) {
  const method = values.method.trim();
  if (!method) return "Enter a method.";
  if (!UUID.test(values.priorityId)) return "Pick a priority.";
  const supabase = await createClient();
  const { error } = await supabase
    .from("shipment_methods")
    .update({
      shipper: text(values.shipper),
      method,
      priority_id: values.priorityId,
      is_active: values.isActive,
    })
    .eq("id", id);
  if (error?.code === "23505") return "That method already exists.";
  if (error?.code === "23503") return "Pick a priority.";
  if (error) return error.message;
  revalidateMethods();
}
