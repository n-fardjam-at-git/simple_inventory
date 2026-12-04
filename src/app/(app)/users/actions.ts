"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, SERVICE_ROLE_HINT } from "@/lib/supabase/admin";
import { requireRoles, type Access, type Role } from "@/lib/auth";

const ROLES: Role[] = ["admin", "warehouse", "sales_rep", "customer", "vendor"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ACCESS: Access[] = ["off", "view", "edit"];

function access(value: string): Access {
  return ACCESS.includes(value as Access) ? (value as Access) : "off";
}

function emailOf(value: string) {
  const email = value.trim().toLowerCase();
  if (!EMAIL.test(email)) return { error: "Enter a valid email." as const };
  return { email };
}

function passwordOf(value: string, required: boolean) {
  const password = value;
  if (!password) {
    if (required) return { error: "Enter a password." as const };
    return { password: "" };
  }
  if (password.length < 8) return { error: "Use at least 8 characters." as const };
  return { password };
}

type Party = {
  role: Role;
  vendor_id: string | null;
  customer_id: string | null;
  title_id: string | null;
  dashboard: "off" | "view";
  stock: Access;
  sales: Access;
  shipping: Access;
  production: Access;
};

function partyFrom(input: {
  role: string;
  title_id: string;
  vendor_id: string;
  customer_id: string;
  dashboard: string;
  stock: string;
  sales: string;
  shipping: string;
  production: string;
}): Party | string {
  if (!ROLES.includes(input.role as Role)) return "Pick a role.";
  const role = input.role as Role;
  const titleId = input.title_id.trim();
  if (titleId && !UUID.test(titleId)) return "Pick a title.";
  let vendor_id: string | null = null;
  let customer_id: string | null = null;
  if (role === "vendor") {
    vendor_id = input.vendor_id.trim() || null;
    if (!vendor_id || !UUID.test(vendor_id)) return "Pick a vendor.";
  } else if (role === "customer") {
    customer_id = input.customer_id.trim() || null;
    if (customer_id && !UUID.test(customer_id)) return "Pick a customer.";
  }
  return {
    role,
    vendor_id,
    customer_id,
    title_id: role === "warehouse" && titleId ? titleId : null,
    dashboard: role === "warehouse" && input.dashboard === "view" ? "view" : "off",
    stock: role === "warehouse" ? access(input.stock) : "off",
    sales: role === "warehouse" ? access(input.sales) : "off",
    shipping: role === "warehouse" ? access(input.shipping) : "off",
    production: role === "warehouse" ? access(input.production) : "off",
  };
}

function authMessage(message: string) {
  const lower = message.toLowerCase();
  if (lower.includes("already") && lower.includes("registered")) return "That email is already a login.";
  if (lower.includes("password")) return "Use at least 8 characters.";
  return message;
}

export async function createLogin(formData: FormData) {
  await requireRoles(["admin"]);
  const display_name = String(formData.get("display_name") ?? "").trim();
  if (!display_name) return "Enter a name.";
  const parsedEmail = emailOf(String(formData.get("email") ?? ""));
  if ("error" in parsedEmail) return parsedEmail.error;
  const parsedPassword = passwordOf(String(formData.get("password") ?? ""), true);
  if ("error" in parsedPassword) return parsedPassword.error;
  const party = partyFrom({
    role: String(formData.get("role") ?? ""),
    title_id: String(formData.get("title_id") ?? ""),
    vendor_id: String(formData.get("vendor_id") ?? ""),
    customer_id: String(formData.get("customer_id") ?? ""),
    dashboard: String(formData.get("dashboard") ?? ""),
    stock: String(formData.get("stock") ?? ""),
    sales: String(formData.get("sales") ?? ""),
    shipping: String(formData.get("shipping") ?? ""),
    production: String(formData.get("production") ?? ""),
  });
  if (typeof party === "string") return party;

  const admin = createAdminClient();
  if (!admin) return SERVICE_ROLE_HINT;

  // A vendor row needs a factory. The signup trigger cannot insert that, so it starts as customer.
  const triggerRole = party.role === "vendor" ? "customer" : party.role;
  const { data, error } = await admin.auth.admin.createUser({
    email: parsedEmail.email,
    password: parsedPassword.password,
    email_confirm: true,
    user_metadata: { display_name, role: triggerRole },
  });
  if (error) return authMessage(error.message);
  const id = data.user?.id;
  if (!id) return "The login was not created.";

  const supabase = await createClient();
  const { error: profileError } = await supabase
    .from("profiles")
    .update({
      display_name,
      role: party.role,
      vendor_id: party.vendor_id,
      customer_id: party.customer_id,
      title_id: party.title_id,
      dashboard: party.dashboard,
      stock: party.stock,
      sales: party.sales,
      shipping: party.shipping,
      production: party.production,
    })
    .eq("id", id);
  if (profileError) {
    await admin.auth.admin.deleteUser(id);
    return profileError.message;
  }
  revalidatePath("/users");
  return null;
}

export async function updateProfile(
  id: string,
  patch: {
    display_name: string;
    email: string;
    previous_email: string;
    password: string;
    role: string;
    title_id: string;
    vendor_id: string;
    customer_id: string;
    dashboard: string;
    stock: string;
    sales: string;
    shipping: string;
    production: string;
  },
) {
  const me = await requireRoles(["admin"]);
  const display_name = patch.display_name.trim();
  if (!display_name) return "Enter a name.";
  const emailText = patch.email.trim().toLowerCase();
  const previousEmail = patch.previous_email.trim().toLowerCase();
  if (emailText && !EMAIL.test(emailText)) return "Enter a valid email.";
  const parsedPassword = passwordOf(patch.password, false);
  if ("error" in parsedPassword) return parsedPassword.error;
  const party = partyFrom(patch);
  if (typeof party === "string") return party;
  if (me.id === id && party.role !== "admin") return "Keep your own admin role.";

  const emailChanged = emailText !== previousEmail;
  const admin = createAdminClient();
  if ((emailChanged || parsedPassword.password) && !admin) return SERVICE_ROLE_HINT;
  if (admin) {
    const { data: existing } = await admin.auth.admin.getUserById(id);
    const { error } = await admin.auth.admin.updateUserById(id, {
      ...(emailText ? { email: emailText, email_confirm: true } : {}),
      ...(parsedPassword.password ? { password: parsedPassword.password } : {}),
      user_metadata: { ...(existing.user?.user_metadata ?? {}), display_name },
    });
    if (error) return authMessage(error.message);
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      display_name,
      role: party.role,
      vendor_id: party.vendor_id,
      customer_id: party.customer_id,
      ...(party.role === "warehouse"
        ? {
            title_id: party.title_id,
            dashboard: party.dashboard,
            stock: party.stock,
            sales: party.sales,
            shipping: party.shipping,
            production: party.production,
          }
        : {}),
    })
    .eq("id", id);
  if (error) return error.message;
  revalidatePath("/users");
  return null;
}

export async function deleteLogin(id: string) {
  const me = await requireRoles(["admin"]);
  if (me.id === id) return "You cannot delete your own login.";
  const admin = createAdminClient();
  if (!admin) return SERVICE_ROLE_HINT;
  const { error } = await admin.auth.admin.deleteUser(id);
  if (error) return error.message;
  revalidatePath("/users");
  return null;
}
