import { dutyAllows, type Duty, type Profile, type Role } from "@/lib/auth";
import { AppMain } from "@/components/layout/AppMain";
import { HideOnReport } from "@/components/layout/HideOnReport";
import { MainNav, type NavEntry, type NavLinkItem } from "@/components/layout/MainNav";
import { StaffNavProvider } from "@/components/layout/StaffNav";
import { ListEditMenuGuard } from "@/components/list/ListEditMenuGuard";
import { SignOutButton } from "@/components/pick/PickListNav";

type NavLink = NavLinkItem & { roles: Role[]; duty?: Duty; accounting?: boolean };

const DASHBOARD: NavLink = {
  href: "/",
  label: "Dashboard",
  roles: ["admin", "warehouse"],
  duty: "dashboard",
};

/** Staff groups. A group is omitted when this role has no page in it. */
const GROUPS: { label: string; links: NavLink[] }[] = [
  {
    label: "Stock",
    links: [
      { href: "/inventory", label: "Inventory", roles: ["admin", "warehouse", "sales_rep"], duty: "stock" },
      { href: "/products", label: "Products", roles: ["admin", "warehouse", "sales_rep"], duty: "stock" },
      { href: "/alerts", label: "Alerts", roles: ["admin", "warehouse", "sales_rep"], duty: "stock" },
    ],
  },
  {
    label: "Sales",
    links: [
      { href: "/customer-orders", label: "Customer orders", roles: ["admin", "warehouse", "sales_rep"], duty: "sales" },
      { href: "/customers", label: "Customers", roles: ["admin", "warehouse", "sales_rep"], duty: "sales" },
      { href: "/draft-orders", label: "Draft orders", roles: ["admin", "warehouse", "sales_rep"], duty: "sales" },
      { href: "/sales-analysis", label: "Sales analysis", roles: ["admin"] },
    ],
  },
  {
    label: "Shipping",
    links: [
      {
        href: "/picking-board",
        label: "Picking & shipment Board",
        roles: ["admin", "warehouse", "sales_rep"],
        duty: "shipping",
        newTab: true,
      },
      { href: "/pick-list", label: "Pick list", roles: ["admin", "warehouse"], duty: "shipping", pickList: true },
      {
        href: "/customer-shipments",
        label: "Customer shipments",
        roles: ["admin", "warehouse", "sales_rep"],
        duty: "shipping",
      },
    ],
  },
  {
    label: "Accounting",
    links: [
      {
        href: "/accounting-shipments",
        label: "Accounting shipments",
        roles: ["admin", "warehouse"],
        duty: "accounting",
      },
    ],
  },
  {
    label: "Production",
    links: [
      { href: "/cutting-orders", label: "Cutting orders", roles: ["admin", "warehouse"], duty: "production" },
      { href: "/vendor-advices", label: "Vendor packing lists", roles: ["admin", "warehouse"], duty: "production" },
      { href: "/vendor-shipments", label: "Vendor shipments", roles: ["admin", "warehouse"], duty: "production" },
      { href: "/vendors", label: "Vendors", roles: ["admin", "warehouse"], duty: "production" },
    ],
  },
  {
    label: "References",
    links: [
      { href: "/brands", label: "Brands", roles: ["admin"] },
      { href: "/collections", label: "Collections", roles: ["admin"] },
      { href: "/items", label: "Items", roles: ["admin"] },
      { href: "/models", label: "Models", roles: ["admin"] },
      { href: "/lots", label: "Lots", roles: ["admin"] },
      { href: "/size-charts", label: "Size charts", roles: ["admin"] },
      { href: "/seasons", label: "Seasons", roles: ["admin"] },
    ],
  },
  {
    label: "Settings",
    links: [
      { href: "/settings/company", label: "Company", roles: ["admin"] },
      { href: "/users", label: "Users", roles: ["admin"] },
      { href: "/staff-titles", label: "Titles", roles: ["admin"] },
      { href: "/payment-terms", label: "Terms", roles: ["admin"] },
      { href: "/shipment-methods", label: "Shipping methods", roles: ["admin"] },
      { href: "/analysis-parameters", label: "Analysis parameters", roles: ["admin"] },
      { href: "/import-templates", label: "Import templates", roles: ["admin"] },
      { href: "/import", label: "Import", roles: ["admin"] },
    ],
  },
];

/** Customer and vendor pages stay on the top row. */
const TOP: NavLink[] = [
  { href: "/shop", label: "Shop", roles: ["customer"] },
  { href: "/my-orders", label: "My online orders", roles: ["customer"] },
  { href: "/orders", label: "All orders", roles: ["customer"] },
  { href: "/vendor-cuttings", label: "Cutting orders", roles: ["vendor"] },
  { href: "/vendor-advices", label: "Vendor packing lists", roles: ["vendor"] },
];

function forRole(
  link: NavLink,
  profile: Profile,
  counts: { packing: number; drafts: number },
  accounting: boolean,
): NavLinkItem | null {
  if (!link.roles.includes(profile.role)) return null;
  if (link.duty && profile.role === "warehouse" && !dutyAllows(profile, link.duty)) return null;
  if (link.accounting && !accounting) return null;
  const badge =
    link.href === "/vendor-advices" && counts.packing > 0
      ? counts.packing
      : link.href === "/draft-orders" && counts.drafts > 0
        ? counts.drafts
        : undefined;
  return { href: link.href, label: link.label, badge, pickList: link.pickList, newTab: link.newTab };
}

export function AppShell({
  tradeName,
  displayName,
  userId,
  profile,
  accounting = false,
  submittedPackingLists = 0,
  submittedOrderRequests = 0,
  children,
}: {
  tradeName: string;
  displayName: string;
  /** The login that owns the pick list kept in this browser. */
  userId: string;
  profile: Profile;
  /** Admin, or warehouse Accounting at View or Edit. */
  accounting?: boolean;
  submittedPackingLists?: number;
  submittedOrderRequests?: number;
  children: React.ReactNode;
}) {
  const role = profile.role;
  const counts = { packing: submittedPackingLists, drafts: submittedOrderRequests };
  const entries: NavEntry[] = [];
  const dashboard = forRole(DASHBOARD, profile, counts, accounting);
  if (dashboard) entries.push({ kind: "link", item: dashboard });
  for (const group of GROUPS) {
    const items = group.links
      .map((link) => forRole(link, profile, counts, accounting))
      .filter((item): item is NavLinkItem => item != null);
    if (items.length > 0) entries.push({ kind: "group", label: group.label, items });
  }
  for (const link of TOP) {
    const item = forRole(link, profile, counts, accounting);
    if (item) entries.push({ kind: "link", item });
  }

  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr] bg-stone-50 text-stone-900">
      <HideOnReport>
        <ListEditMenuGuard />
        <header className="shrink-0 border-b border-stone-200 bg-white print:hidden">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
            <div>
              <p className="text-lg font-semibold tracking-tight">{tradeName}</p>
              <p className="text-xs text-stone-500">Wholesale inventory</p>
            </div>
            <form action="/logout" method="post" className="text-sm text-stone-600">
              <span className="mr-3">
                {displayName} · {role.replace("_", " ")}
              </span>
              <SignOutButton />
            </form>
          </div>
          <MainNav entries={entries} userId={userId} />
        </header>
      </HideOnReport>
      <StaffNavProvider entries={entries} userId={userId}>
        <AppMain customerHome={profile.role === "customer"}>{children}</AppMain>
      </StaffNavProvider>
    </div>
  );
}
