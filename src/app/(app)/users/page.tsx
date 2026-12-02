import { createClient } from "@/lib/supabase/server";
import { requireRoles } from "@/lib/auth";
import { PageTitle } from "@/components/ui";
import { FitPage } from "@/components/list/FitList";
import { titleFrom } from "@/lib/staff-name";
import { UsersTable, type UserRow } from "./UsersTable";

function rel<T>(raw: unknown): T | null {
  return (Array.isArray(raw) ? raw[0] : raw) as T | null;
}

export default async function UsersPage() {
  await requireRoles(["admin"]);
  const supabase = await createClient();
  const { data: profiles } = await supabase
    .from("profiles")
    .select(
      "id, display_name, role, title_id, staff_titles ( name ), vendor_id, customer_id, stock, sales, shipping, production, vendors ( name ), customers!profiles_customer_id_fkey ( company_name )",
    )
    .order("display_name");
  const { data: titles } = await supabase.from("staff_titles").select("id, name").order("name");
  const { data: vendors } = await supabase.from("vendors").select("id, name").order("name");
  const { data: customers } = await supabase
    .from("customers")
    .select("id, company_name")
    .order("company_name");

  const rows: UserRow[] = (profiles ?? []).map((p) => ({
    id: p.id,
    display_name: p.display_name,
    role: p.role,
    title_id: p.title_id,
    title: titleFrom(p.staff_titles),
    vendor_id: p.vendor_id,
    customer_id: p.customer_id,
    vendor_name: rel<{ name: string }>(p.vendors)?.name ?? null,
    customer_name: rel<{ company_name: string }>(p.customers)?.company_name ?? null,
    stock: p.stock === "view" || p.stock === "edit" ? p.stock : "off",
    sales: p.sales === "view" || p.sales === "edit" ? p.sales : "off",
    shipping: p.shipping === "view" || p.shipping === "edit" ? p.shipping : "off",
    production: p.production === "view" || p.production === "edit" ? p.production : "off",
  }));

  return (
    <div>
      <PageTitle title="Users" />
      <FitPage>
        <UsersTable
          rows={rows}
          titles={(titles ?? []).map((title) => ({ id: title.id, name: title.name }))}
          vendors={(vendors ?? []).map((v) => ({ id: v.id, name: v.name }))}
          customers={(customers ?? []).map((c) => ({
            id: c.id,
            name: c.company_name,
          }))}
        />
      </FitPage>
    </div>
  );
}
