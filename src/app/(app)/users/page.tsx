import { createClient } from "@/lib/supabase/server";
import { createAdminClient, SERVICE_ROLE_HINT } from "@/lib/supabase/admin";
import { requireRoles, titleArea, type Role } from "@/lib/auth";
import { DismissNote } from "@/components/DismissNote";
import { PageTitle } from "@/components/ui";
import { FitPage } from "@/components/list/FitList";
import { titleFrom } from "@/lib/staff-name";
import { UsersTable, type UserRow } from "./UsersTable";

async function loginEmails() {
  const admin = createAdminClient();
  if (!admin) return { emails: {} as Record<string, string>, notice: SERVICE_ROLE_HINT };
  const emails: Record<string, string> = {};
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) return { emails, notice: error.message };
    for (const user of data.users) {
      if (user.email) emails[user.id] = user.email;
    }
    if (data.users.length < 200) break;
  }
  return { emails, notice: null as string | null };
}

const TABS: { id: "all" | Role; label: string }[] = [
  { id: "all", label: "All" },
  { id: "warehouse", label: "Warehouse" },
  { id: "sales_rep", label: "Sales rep" },
  { id: "admin", label: "Admin" },
  { id: "customer", label: "Customer" },
  { id: "vendor", label: "Vendor" },
];

function loginTab(value: string | undefined): "all" | Role {
  return TABS.some((tab) => tab.id === value) ? (value as "all" | Role) : "all";
}

function rel<T>(raw: unknown): T | null {
  return (Array.isArray(raw) ? raw[0] : raw) as T | null;
}

function titleIdsFrom(raw: unknown) {
  const rows = Array.isArray(raw) ? raw : [];
  return rows
    .map((row) => (row && typeof row === "object" ? (row as { title_id?: string }).title_id : null))
    .filter((id): id is string => Boolean(id));
}

function titleHint(
  ids: string[],
  titles: { id: string; name: string; description: string }[],
) {
  const notes = ids
    .map((id) => titles.find((title) => title.id === id))
    .filter((title): title is { id: string; name: string; description: string } => Boolean(title))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }))
    .map((title) => title.description.trim())
    .filter(Boolean);
  return notes.length ? notes.join(" ") : null;
}

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const { type } = await searchParams;
  const tab = loginTab(type);
  const me = await requireRoles(["admin"]);
  const { emails, notice } = await loginEmails();
  const supabase = await createClient();
  const { data: profiles, error: profilesError } = await supabase
    .from("profiles")
    .select(
      "id, display_name, role, profile_titles ( title_id, staff_titles ( name ) ), vendor_id, customer_id, dashboard, stock, sales, shipping, accounting, production, vendors ( name ), customers!profiles_customer_id_fkey ( company_name )",
    )
    .order("display_name");
  const { data: titles, error: titlesError } = await supabase
    .from("staff_titles")
    .select("id, name, area, description")
    .order("name");
  const { data: vendors } = await supabase.from("vendors").select("id, name").order("name");
  const { data: customers } = await supabase
    .from("customers")
    .select("id, company_name")
    .order("company_name");

  const titleChoices = (titles ?? []).flatMap((title) => {
    const area = titleArea(title.area);
    return area
      ? [{ id: title.id, name: title.name, area, description: title.description ?? "" }]
      : [];
  });

  const rows: UserRow[] = (profiles ?? []).map((p) => ({
    id: p.id,
    display_name: p.display_name,
    email: emails[p.id] ?? "",
    role: p.role,
    title_ids: titleIdsFrom(p.profile_titles),
    title: titleFrom(p.profile_titles),
    titleHint: titleHint(titleIdsFrom(p.profile_titles), titleChoices),
    vendor_id: p.vendor_id,
    customer_id: p.customer_id,
    vendor_name: rel<{ name: string }>(p.vendors)?.name ?? null,
    customer_name: rel<{ company_name: string }>(p.customers)?.company_name ?? null,
    dashboard: p.dashboard === "view" ? "view" : "off",
    stock: p.stock === "view" || p.stock === "edit" ? p.stock : "off",
    sales: p.sales === "view" || p.sales === "edit" ? p.sales : "off",
    shipping: p.shipping === "view" || p.shipping === "edit" ? p.shipping : "off",
    accounting: p.accounting === "view" || p.accounting === "edit" ? p.accounting : "off",
    production: p.production === "view" || p.production === "edit" ? p.production : "off",
  }));

  return (
    <div>
      <PageTitle title="Users" />
      {notice ? (
        <DismissNote className="mb-3 text-sm text-amber-800">{notice}</DismissNote>
      ) : null}
      {profilesError || titlesError ? (
        <DismissNote className="mb-3 text-sm text-red-700">
          {profilesError?.message ?? titlesError?.message}
        </DismissNote>
      ) : null}
      <FitPage>
        <UsersTable
          rows={rows}
          tab={tab}
          meId={me.id}
          titles={titleChoices}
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
