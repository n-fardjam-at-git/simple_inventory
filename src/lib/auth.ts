import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { titleNames } from "@/lib/staff-name";
import type { Access, Duty, Role } from "@/lib/staff-duty";

export type { Access, Duty, Role, TitleArea } from "@/lib/staff-duty";
export { TITLE_AREAS, titleArea } from "@/lib/staff-duty";

export type Profile = {
  id: string;
  role: Role;
  display_name: string;
  /** Warehouse only. Off hides Dashboard. There is no Edit. */
  dashboard: "off" | "view";
  stock: Access;
  sales: Access;
  shipping: Access;
  accounting: Access;
  production: Access;
};

function accessLevel(value: unknown): Access {
  if (value === "view" || value === "edit") return value;
  return "off";
}

export async function getProfile(): Promise<Profile | null> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return null;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from("profiles")
    .select("id, role, display_name, dashboard, stock, sales, shipping, accounting, production")
    .eq("id", user.id)
    .maybeSingle();
  if (!data) return null;
  return {
    id: data.id,
    role: data.role as Role,
    display_name: data.display_name,
    dashboard: data.dashboard === "view" ? "view" : "off",
    stock: accessLevel(data.stock),
    sales: accessLevel(data.sales),
    shipping: accessLevel(data.shipping),
    accounting: accessLevel(data.accounting),
    production: accessLevel(data.production),
  };
}

/** Admin counts as edit on every duty. Other roles are not warehouse duties. */
export function dutyAllows(profile: Profile, duty: Duty, mode: "view" | "edit" = "view") {
  if (profile.role === "admin") return true;
  if (profile.role !== "warehouse") return false;
  const level = profile[duty];
  if (mode === "edit") return level === "edit";
  return level === "view" || level === "edit";
}

/** Where this login starts, and where a refused page sends them. */
export function homePath(profile: Profile) {
  if (profile.role === "customer") return "/";
  if (profile.role === "sales_rep") return "/customer-orders";
  if (profile.role === "vendor") return "/vendor-advices";
  if (profile.role === "admin" || profile.dashboard === "view") return "/";
  const areas: { duty: Duty; href: string }[] = [
    { duty: "stock", href: "/products" },
    { duty: "sales", href: "/customers" },
    { duty: "shipping", href: "/pick-list" },
    { duty: "accounting", href: "/accounting-shipments" },
    { duty: "production", href: "/cutting-orders" },
  ];
  return areas.find((area) => dutyAllows(profile, area.duty))?.href ?? "/";
}

/** A warehouse login without this duty leaves the page. Admin and other roles stay. */
export function enforceDuty(profile: Profile, duty: Duty, mode: "view" | "edit" = "view") {
  if (profile.role === "warehouse" && !dutyAllows(profile, duty, mode)) redirect(homePath(profile));
}

/** Packing list and invoice: Shipping, or Accounting. */
export function enforceShippingOrAccounting(profile: Profile) {
  if (profile.role !== "warehouse") return;
  if (dutyAllows(profile, "shipping") || dutyAllows(profile, "accounting")) return;
  redirect(homePath(profile));
}

async function profileHasTitle(profile: Profile, title: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("profile_titles")
    .select("staff_titles ( name )")
    .eq("profile_id", profile.id);
  const want = title.toLocaleLowerCase("en");
  return titleNames(data).some((name) => name.toLocaleLowerCase("en") === want);
}

/** Admin, or warehouse with Accounting at Edit and the Accounting title. */
export async function canShipCustomerShipment(profile: Profile) {
  if (profile.role === "admin") return true;
  if (!dutyAllows(profile, "accounting", "edit")) return false;
  return profileHasTitle(profile, "Accounting");
}

/** Admin, or warehouse with Accounting at View or Edit. */
export async function canSeeAccountingShipments(profile: Profile) {
  if (profile.role === "admin") return true;
  return profile.role === "warehouse" && dutyAllows(profile, "accounting");
}

export async function requireAccountingShipments() {
  const profile = await requireRoles(["admin", "warehouse"]);
  enforceDuty(profile, "accounting");
  return profile;
}

export async function requireUser() {
  const profile = await getProfile();
  if (!profile) redirect("/login");
  return profile;
}

export async function requireRoles(roles: Role[]) {
  const profile = await requireUser();
  if (!roles.includes(profile.role)) redirect(homePath(profile));
  return profile;
}

export function canSeeNav(role: Role, href: string) {
  if (role === "admin") return true;
  if (role === "vendor") {
    return (
      href === "/vendor-advices" ||
      href.startsWith("/vendor-advices/") ||
      href === "/vendor-cuttings" ||
      href.startsWith("/vendor-cuttings/")
    );
  }
  const warehouse = [
    "/",
    "/products",
    "/inventory",
    "/alerts",
    "/vendors",
    "/cutting-orders",
    "/vendor-shipments",
    "/pick-list",
    "/customer-shipments",
    "/accounting-shipments",
    "/customer-orders",
    "/customers",
  ];
  const sales = ["/", "/products", "/inventory", "/alerts", "/customer-shipments", "/customer-orders", "/customers"];
  const customer = ["/", "/shop", "/my-orders", "/orders"];
  if (role === "warehouse") return warehouse.some((p) => href === p || href.startsWith(p + "/"));
  if (role === "sales_rep") return sales.some((p) => href === p || href.startsWith(p + "/"));
  return customer.some((p) => href === p || href.startsWith(p + "/"));
}
