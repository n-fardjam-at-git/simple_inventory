"use server";

import { revalidatePath } from "next/cache";
import { enforceDuty, requireRoles } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/** Sets a pending shipment to Picking and stores the picker. A blank picker is cleared. */
export async function startPicking(shipmentId: string, pickerId: string): Promise<string | null> {
  const profile = await requireRoles(["admin", "warehouse"]);
  enforceDuty(profile, "shipping", "edit");
  const supabase = await createClient();

  const picker = pickerId.trim() || null;
  if (picker) {
    const { data: person } = await supabase
      .from("profiles")
      .select("id, role, shipping")
      .eq("id", picker)
      .maybeSingle();
    const allowed =
      person?.role === "admin" || person?.shipping === "view" || person?.shipping === "edit";
    if (!allowed) return "Pick a picker from the list.";
  }

  const { data, error } = await supabase
    .from("customer_shipments")
    .update({ status: "picking", picker_id: picker })
    .eq("id", shipmentId)
    .eq("status", "pending")
    .select("id");
  if (error) return error.message;
  if (!data?.length) return "Only a pending shipment can be picked.";

  revalidatePath("/picking-board");
  revalidatePath("/customer-shipments");
  revalidatePath(`/customer-shipments/${shipmentId}`);
  return null;
}
