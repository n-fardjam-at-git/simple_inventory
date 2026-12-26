"use client";

import { useEffect, useState, useTransition, type MutableRefObject } from "react";
import { createPortal } from "react-dom";
import { Card, Btn } from "@/components/ui";
import { ComboBox } from "@/components/ComboBox";
import { DismissNote } from "@/components/DismissNote";
import { TITLE_AREAS, type Access, type Role, type TitleArea } from "@/lib/staff-duty";
import { TitleChecks } from "./TitleChecks";
import type { UserRow } from "./UsersTable";

const ROLES: { id: Role; label: string }[] = [
  { id: "warehouse", label: "Warehouse" },
  { id: "admin", label: "Admin" },
  { id: "sales_rep", label: "Sales rep" },
  { id: "customer", label: "Customer" },
  { id: "vendor", label: "Vendor" },
];

const DASHBOARD: { id: "off" | "view"; label: string }[] = [
  { id: "off", label: "Off" },
  { id: "view", label: "View" },
];

const ACCESS: { id: Access; label: string }[] = [
  { id: "off", label: "Off" },
  { id: "view", label: "View" },
  { id: "edit", label: "Edit" },
];

const inputClass = "w-full rounded border px-2 py-1";

export type TitleChoice = { id: string; name: string; area: TitleArea; description: string };

export type UserCardValues = {
  display_name: string;
  email: string;
  password: string;
  role: string;
  title_ids: string[];
  vendor_id: string;
  customer_id: string;
  dashboard: "off" | "view";
  stock: Access;
  sales: Access;
  shipping: Access;
  accounting: Access;
  production: Access;
};

export function blankUser(role: Role): UserCardValues {
  return {
    display_name: "",
    email: "",
    password: "",
    role,
    title_ids: [],
    vendor_id: "",
    customer_id: "",
    dashboard: "view",
    stock: "off",
    sales: "off",
    shipping: "off",
    accounting: "off",
    production: "off",
  };
}

export function valuesFromRow(row: UserRow): UserCardValues {
  return {
    display_name: row.display_name,
    email: row.email,
    password: "",
    role: row.role,
    title_ids: row.title_ids,
    vendor_id: row.vendor_id ?? "",
    customer_id: row.customer_id ?? "",
    dashboard: row.dashboard,
    stock: row.stock,
    sales: row.sales,
    shipping: row.shipping,
    accounting: row.accounting,
    production: row.production,
  };
}

function sameIds(a: string[], b: string[]) {
  return a.slice().sort().join() === b.slice().sort().join();
}

function titlesForOpenAreas(titleIds: string[], titles: TitleChoice[], duties: Record<TitleArea, Access>) {
  const open = new Set(TITLE_AREAS.filter((area) => duties[area.id] !== "off").map((area) => area.id));
  const byId = new Map(titles.map((title) => [title.id, title]));
  return titleIds.filter((id) => {
    const title = byId.get(id);
    return title != null && open.has(title.area);
  });
}

export function UserCard({
  title,
  initial,
  adding,
  fixedRole,
  titles,
  vendors,
  customers,
  persistRef,
  onDirtyChange,
  onCancel,
  onSubmit,
}: {
  title: string;
  initial: UserCardValues;
  adding: boolean;
  /** Set by the selected tab. All leaves the role open. */
  fixedRole: Role | null;
  titles: TitleChoice[];
  vendors: { id: string; name: string }[];
  customers: { id: string; name: string }[];
  persistRef?: MutableRefObject<() => Promise<boolean>>;
  onDirtyChange: (dirty: boolean) => void;
  onCancel: () => void;
  onSubmit: (values: UserCardValues) => Promise<string | null | undefined>;
}) {
  const [name, setName] = useState(initial.display_name);
  const [email, setEmail] = useState(initial.email);
  const [password, setPassword] = useState(initial.password);
  const [role, setRole] = useState(initial.role);
  const [titleIds, setTitleIds] = useState(initial.title_ids);
  const [vendorId, setVendorId] = useState(initial.vendor_id);
  const [customerId, setCustomerId] = useState(initial.customer_id);
  const [dashboard, setDashboard] = useState<"off" | "view">(initial.dashboard);
  const [stock, setStock] = useState<Access>(initial.stock);
  const [sales, setSales] = useState<Access>(initial.sales);
  const [shipping, setShipping] = useState<Access>(initial.shipping);
  const [accounting, setAccounting] = useState<Access>(initial.accounting);
  const [production, setProduction] = useState<Access>(initial.production);
  const [err, setErr] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const duties: Record<TitleArea, Access> = {
    stock,
    sales,
    shipping,
    accounting,
    production,
  };
  const setDuty = {
    stock: setStock,
    sales: setSales,
    shipping: setShipping,
    accounting: setAccounting,
    production: setProduction,
  };
  const keptTitles = titlesForOpenAreas(titleIds, titles, duties);

  const values: UserCardValues = {
    display_name: name,
    email,
    password,
    role: fixedRole ?? role,
    title_ids: keptTitles,
    vendor_id: vendorId,
    customer_id: customerId,
    dashboard,
    stock,
    sales,
    shipping,
    accounting,
    production,
  };
  const dirty =
    name !== initial.display_name ||
    email !== initial.email ||
    password !== initial.password ||
    (fixedRole ?? role) !== initial.role ||
    !sameIds(keptTitles, initial.title_ids) ||
    vendorId !== initial.vendor_id ||
    customerId !== initial.customer_id ||
    dashboard !== initial.dashboard ||
    stock !== initial.stock ||
    sales !== initial.sales ||
    shipping !== initial.shipping ||
    accounting !== initial.accounting ||
    production !== initial.production;

  function close() {
    if (!saving) onCancel();
  }

  function changeDuty(area: TitleArea, next: Access) {
    setDuty[area](next);
    if (next === "off") {
      const drop = new Set(titles.filter((item) => item.area === area).map((item) => item.id));
      setTitleIds((ids) => ids.filter((id) => !drop.has(id)));
    }
  }

  function persist() {
    return new Promise<boolean>((resolve) => {
      if (values.role === "warehouse" && keptTitles.length === 0) {
        setErr("Pick at least one title.");
        resolve(false);
        return;
      }
      start(async () => {
        const message = await onSubmit(values);
        if (message) {
          setErr(message);
          resolve(false);
          return;
        }
        setErr(null);
        resolve(true);
      });
    });
  }

  if (persistRef) persistRef.current = persist;

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  if (typeof document === "undefined") return null;

  const currentRole = values.role;

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-transparent p-4"
      onClick={close}
    >
      <Card
        className="max-h-[90vh] w-full max-w-lg overflow-auto shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="min-w-0 font-medium">{title}</p>
          <button
            type="button"
            className="rounded border border-stone-300 px-2.5 py-1 text-lg leading-none text-stone-700 hover:bg-stone-100"
            aria-label="Close"
            onClick={close}
          >
            ×
          </button>
        </div>
        <div className="space-y-3 text-sm">
          <label className="block">
            <span className="mb-1 block text-xs text-stone-500">Name</span>
            <input
              className={inputClass}
              value={name}
              aria-label="Name"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-stone-500">Email</span>
            <input
              type="email"
              className={inputClass}
              value={email}
              aria-label="Email"
              autoComplete="off"
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-stone-500">
              {adding ? "Password" : "New password"}
            </span>
            <input
              type="password"
              className={inputClass}
              value={password}
              aria-label={adding ? "Password" : "New password"}
              autoComplete="new-password"
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {fixedRole ? null : (
            <label className="block">
              <span className="mb-1 block text-xs text-stone-500">Role</span>
              <select
                className={inputClass}
                value={role}
                aria-label="Role"
                onChange={(e) => {
                  const next = e.target.value;
                  setRole(next);
                  if (next !== "vendor") setVendorId("");
                  if (next !== "customer") setCustomerId("");
                }}
              >
                {ROLES.map((choice) => (
                  <option key={choice.id} value={choice.id}>
                    {choice.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {currentRole === "vendor" ? (
            <label className="block">
              <span className="mb-1 block text-xs text-stone-500">Vendor</span>
              <ComboBox
                required
                aria-label="Vendor"
                placeholder="Vendor"
                value={vendorId}
                onChange={setVendorId}
                options={vendors.map((vendor) => ({ id: vendor.id, label: vendor.name }))}
              />
            </label>
          ) : null}
          {currentRole === "customer" ? (
            <label className="block">
              <span className="mb-1 block text-xs text-stone-500">Customer</span>
              <ComboBox
                allowEmpty
                aria-label="Customer"
                placeholder="Customer"
                value={customerId}
                onChange={setCustomerId}
                options={customers.map((customer) => ({ id: customer.id, label: customer.name }))}
              />
            </label>
          ) : null}
          {currentRole === "warehouse" ? (
            <div className="space-y-3">
              <label className="block">
                <span className="mb-1 block text-xs text-stone-500">Dashboard</span>
                <select
                  aria-label="Dashboard"
                  className={inputClass}
                  value={dashboard}
                  onChange={(e) => setDashboard(e.target.value === "view" ? "view" : "off")}
                >
                  {DASHBOARD.map((choice) => (
                    <option key={choice.id} value={choice.id}>
                      {choice.label}
                    </option>
                  ))}
                </select>
              </label>
              {TITLE_AREAS.map((area) => {
                const branchTitles = titles.filter((item) => item.area === area.id);
                const open = duties[area.id] !== "off";
                return (
                  <div key={area.id}>
                    <label className="block">
                      <span className="mb-1 block text-xs text-stone-500">{area.label}</span>
                      <select
                        aria-label={area.label}
                        className={inputClass}
                        value={duties[area.id]}
                        onChange={(e) => changeDuty(area.id, e.target.value as Access)}
                      >
                        {ACCESS.map((choice) => (
                          <option key={choice.id} value={choice.id}>
                            {choice.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    {open && branchTitles.length > 0 ? (
                      <div className="mt-1.5">
                        <TitleChecks titles={branchTitles} value={keptTitles} onChange={setTitleIds} />
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}
          {err ? <DismissNote onDismiss={() => setErr(null)}>{err}</DismissNote> : null}
          {dirty || saving ? (
            <div className="flex items-center gap-2">
              <Btn type="button" busy={saving} onClick={() => void persist()}>
                Save
              </Btn>
              <button
                type="button"
                className="rounded border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-800 hover:bg-stone-50"
                onClick={close}
              >
                Cancel
              </button>
            </div>
          ) : null}
        </div>
      </Card>
    </div>,
    document.body,
  );
}
