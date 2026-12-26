"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { titleArea } from "@/lib/auth";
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

function titleMenu(raw: string) {
  const area = titleArea(raw);
  if (!area) return { error: "Pick a menu." as const };
  return { area };
}

function titleDescription(raw: string) {
  const description = toSentenceCase(raw.trim());
  if (description.length > 120) return { error: "Description is too long." as const };
  return { description };
}

export async function addStaffTitle(formData: FormData) {
  const parsed = titleName(String(formData.get("name") ?? ""));
  if ("error" in parsed) return parsed.error;
  const menu = titleMenu(String(formData.get("area") ?? ""));
  if ("error" in menu) return menu.error;
  const note = titleDescription(String(formData.get("description") ?? ""));
  if ("error" in note) return note.error;
  const supabase = await createClient();
  const { error } = await supabase
    .from("staff_titles")
    .insert({ name: parsed.name, area: menu.area, description: note.description });
  if (error?.code === "23505") return "That title already exists.";
  if (error) return error.message;
  revalidateTitles();
}

export async function updateStaffTitle(id: string, name: string, area: string, description: string) {
  const parsed = titleName(name);
  if ("error" in parsed) return parsed.error;
  const menu = titleMenu(area);
  if ("error" in menu) return menu.error;
  const note = titleDescription(description);
  if ("error" in note) return note.error;
  const supabase = await createClient();
  const { error } = await supabase
    .from("staff_titles")
    .update({ name: parsed.name, area: menu.area, description: note.description })
    .eq("id", id);
  if (error?.code === "23505") return "That title already exists.";
  if (error?.message.includes("A title needs View or Edit on its menu.")) {
    return "A title needs View or Edit on its menu.";
  }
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
