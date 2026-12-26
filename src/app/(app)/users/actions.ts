"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, SERVICE_ROLE_HINT } from "@/lib/supabase/admin";
import { requireRoles, titleArea, type Access, type Role, type TitleArea } from "@/lib/auth";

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
  title_ids: string[];
  dashboard: "off" | "view";
  stock: Access;
  sales: Access;
  shipping: Access;
  accounting: Access;
  production: Access;
};

function titleIdsOf(raw: string[]) {
  const ids = [...new Set(raw.map((value) => value.trim()).filter(Boolean))];
  if (ids.some((id) => !UUID.test(id))) return "Pick a title.";
  return ids;
}

function partyFrom(input: {
  role: string;
  title_ids: string[];
  vendor_id: string;
  customer_id: string;
  dashboard: string;
  stock: string;
  sales: string;
  shipping: string;
  accounting: string;
  production: string;
}): Party | string {
  if (!ROLES.includes(input.role as Role)) return "Pick a role.";
  const role = input.role as Role;
  const title_ids = titleIdsOf(input.title_ids);
  if (typeof title_ids === "string") return title_ids;
  if (role === "warehouse" && title_ids.length === 0) return "Pick at least one title.";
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
    title_ids: role === "warehouse" ? title_ids : [],
    dashboard: role === "warehouse" && input.dashboard === "view" ? "view" : "off",
    stock: role === "warehouse" ? access(input.stock) : "off",
    sales: role === "warehouse" ? access(input.sales) : "off",
    shipping: role === "warehouse" ? access(input.shipping) : "off",
    accounting: role === "warehouse" ? access(input.accounting) : "off",
    production: role === "warehouse" ? access(input.production) : "off",
  };
}

function authMessage(message: string) {
  const lower = message.toLowerCase();
  if (lower.includes("already") && lower.includes("registered")) return "That email is already a login.";
  if (lower.includes("password")) return "Use at least 8 characters.";
  return message;
}

function titleMessage(message: string) {
  if (message.includes("Pick at least one title.")) return "Pick at least one title.";
  if (message.includes("Pick a title.")) return "Pick a title.";
  if (message.includes("A title needs View or Edit on its menu.")) {
    return "A title needs View or Edit on its menu.";
  }
  return message;
}

async function titlesFitDuties(
  supabase: Awaited<ReturnType<typeof createClient>>,
  party: Party,
) {
  if (party.role !== "warehouse") return null;
  const { data, error } = await supabase.from("staff_titles").select("id, area").in("id", party.title_ids);
  if (error) return error.message;
  const duties: Record<TitleArea, Access> = {
    stock: party.stock,
    sales: party.sales,
    shipping: party.shipping,
    accounting: party.accounting,
    production: party.production,
  };
  for (const row of data ?? []) {
    const area = titleArea(row.area);
    if (!area || duties[area] === "off") return "A title needs View or Edit on its menu.";
  }
  if ((data ?? []).length !== party.title_ids.length) return "Pick a title.";
  return null;
}

async function saveTitles(
  supabase: Awaited<ReturnType<typeof createClient>>,
  profileId: string,
  titleIds: string[],
) {
  const { error } = await supabase.rpc("replace_profile_titles", {
    p_profile_id: profileId,
    p_title_ids: titleIds,
  });
  return error ? titleMessage(error.message) : null;
}

async function saveWarehouseAccess(
  supabase: Awaited<ReturnType<typeof createClient>>,
  profileId: string,
  party: Party,
) {
  const { error } = await supabase.rpc("save_warehouse_access", {
    p_profile_id: profileId,
    p_dashboard: party.dashboard,
    p_stock: party.stock,
    p_sales: party.sales,
    p_shipping: party.shipping,
    p_accounting: party.accounting,
    p_production: party.production,
    p_title_ids: party.title_ids,
  });
  return error ? titleMessage(error.message) : null;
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
    title_ids: formData.getAll("title_id").map(String),
    vendor_id: String(formData.get("vendor_id") ?? ""),
    customer_id: String(formData.get("customer_id") ?? ""),
    dashboard: String(formData.get("dashboard") ?? ""),
    stock: String(formData.get("stock") ?? ""),
    sales: String(formData.get("sales") ?? ""),
    shipping: String(formData.get("shipping") ?? ""),
    accounting: String(formData.get("accounting") ?? ""),
    production: String(formData.get("production") ?? ""),
  });
  if (typeof party === "string") return party;

  const admin = createAdminClient();
  if (!admin) return SERVICE_ROLE_HINT;

  const supabase = await createClient();
  const fit = await titlesFitDuties(supabase, party);
  if (fit) return fit;

  // A vendor row needs a factory, and a warehouse row needs titles before that role is set.
  const triggerRole = party.role === "vendor" || party.role === "warehouse" ? "customer" : party.role;
  const { data, error } = await admin.auth.admin.createUser({
    email: parsedEmail.email,
    password: parsedPassword.password,
    email_confirm: true,
    user_metadata: { display_name, role: triggerRole },
  });
  if (error) return authMessage(error.message);
  const id = data.user?.id;
  if (!id) return "The login was not created.";

  if (party.role === "warehouse") {
    const titleError = await saveTitles(supabase, id, party.title_ids);
    if (titleError) {
      await admin.auth.admin.deleteUser(id);
      return titleError;
    }
  }
  const { error: profileError } = await supabase
    .from("profiles")
    .update({
      display_name,
      role: party.role,
      vendor_id: party.vendor_id,
      customer_id: party.customer_id,
      dashboard: party.dashboard,
      stock: party.stock,
      sales: party.sales,
      shipping: party.shipping,
      accounting: party.accounting,
      production: party.production,
    })
    .eq("id", id);
  if (profileError) {
    await admin.auth.admin.deleteUser(id);
    return titleMessage(profileError.message);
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
    title_ids: string[];
    vendor_id: string;
    customer_id: string;
    dashboard: string;
    stock: string;
    sales: string;
    shipping: string;
    accounting: string;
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
  const fit = await titlesFitDuties(supabase, party);
  if (fit) return fit;

  const { data: current } = await supabase.from("profiles").select("role").eq("id", id).maybeSingle();
  if (!current) return "That login is no longer here.";

  if (party.role === "warehouse" && current.role !== "warehouse") {
    const titleError = await saveTitles(supabase, id, party.title_ids);
    if (titleError) return titleError;
  }

  const { error } = await supabase
    .from("profiles")
    .update({
      display_name,
      role: party.role,
      vendor_id: party.vendor_id,
      customer_id: party.customer_id,
      ...(party.role === "warehouse" && current.role !== "warehouse"
        ? {
            dashboard: party.dashboard,
            stock: party.stock,
            sales: party.sales,
            shipping: party.shipping,
            accounting: party.accounting,
            production: party.production,
          }
        : {}),
    })
    .eq("id", id);
  if (error) return titleMessage(error.message);

  if (party.role === "warehouse" && current.role === "warehouse") {
    const accessError = await saveWarehouseAccess(supabase, id, party);
    if (accessError) return accessError;
  }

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
