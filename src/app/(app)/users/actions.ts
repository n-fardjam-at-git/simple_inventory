"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRoles, type Access, type Role } from "@/lib/auth";

const ROLES: Role[] = ["admin", "warehouse", "sales_rep", "customer", "vendor"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACCESS: Access[] = ["off", "view", "edit"];

function access(value: string): Access {
  return ACCESS.includes(value as Access) ? (value as Access) : "off";
}

export async function updateProfile(
  id: string,
  patch: {
    display_name: string;
    role: string;
    title_id: string;
    vendor_id: string;
    customer_id: string;
    stock: string;
    sales: string;
    shipping: string;
    production: string;
  },
) {
  const me = await requireRoles(["admin"]);
  const display_name = patch.display_name.trim();
  if (!display_name) return "Enter a name.";
  if (!ROLES.includes(patch.role as Role)) return "Pick a role.";
  const role = patch.role as Role;
  if (me.id === id && role !== "admin") return "Keep your own admin role.";
  const titleId = patch.title_id.trim();
  if (titleId && !UUID.test(titleId)) return "Pick a title.";

  let vendor_id: string | null = null;
  let customer_id: string | null = null;
  if (role === "vendor") {
    vendor_id = patch.vendor_id.trim() || null;
    if (!vendor_id) return "Pick a vendor.";
  } else if (role === "customer") {
    customer_id = patch.customer_id.trim() || null;
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      display_name,
      role,
      vendor_id,
      customer_id,
      ...(role === "warehouse"
        ? {
            title_id: titleId || null,
            stock: access(patch.stock),
            sales: access(patch.sales),
            shipping: access(patch.shipping),
            production: access(patch.production),
          }
        : {}),
    })
    .eq("id", id);
  if (error) return error.message;
  revalidatePath("/users");
  return null;
}
