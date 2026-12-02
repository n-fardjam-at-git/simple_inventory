"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { toSentenceCase } from "@/lib/text-case";

function revalidateTitles() {
  revalidatePath("/staff-titles");
  revalidatePath("/users");
  revalidatePath("/customer-shipments");
  revalidatePath("/picking-board");
}

function titleName(raw: string) {
  const name = toSentenceCase(raw.trim());
  if (!name) return { error: "Enter a title." as const };
  if (name.length > 40) return { error: "Title is too long." as const };
  return { name };
}

export async function addStaffTitle(formData: FormData) {
  const parsed = titleName(String(formData.get("name") ?? ""));
  if ("error" in parsed) return parsed.error;
  const supabase = await createClient();
  const { error } = await supabase.from("staff_titles").insert({ name: parsed.name });
  if (error?.code === "23505") return "That title already exists.";
  if (error) return error.message;
  revalidateTitles();
}

export async function updateStaffTitle(id: string, name: string) {
  const parsed = titleName(name);
  if ("error" in parsed) return parsed.error;
  const supabase = await createClient();
  const { error } = await supabase.from("staff_titles").update({ name: parsed.name }).eq("id", id);
  if (error?.code === "23505") return "That title already exists.";
  if (error) return error.message;
  revalidateTitles();
}

export async function deleteStaffTitle(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("staff_titles").delete().eq("id", id);
  if (error?.code === "23503") return "This title is still on a user.";
  if (error) return error.message;
  revalidateTitles();
}
