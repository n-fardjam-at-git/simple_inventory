"use client";

import Link from "next/link";
import { DismissNote } from "@/components/DismissNote";
import { useState, useTransition } from "react";
import { SelectableRow, RowButtons, useList, useListRow } from "@/components/list/ListTable";
import { FitList } from "@/components/list/FitList";
import { ComboBox } from "@/components/ComboBox";
import { deleteLogin, updateProfile } from "./actions";
import type { Access, Role } from "@/lib/auth";

const DUTIES = ["stock", "sales", "shipping", "production"] as const;
const DASHBOARD: { id: "off" | "view"; label: string }[] = [
  { id: "off", label: "Off" },
  { id: "view", label: "View" },
];
const ACCESS: { id: Access; label: string }[] = [
  { id: "off", label: "Off" },
  { id: "view", label: "View" },
  { id: "edit", label: "Edit" },
];

const ROLES: { id: Role; label: string }[] = [
  { id: "admin", label: "Admin" },
  { id: "warehouse", label: "Warehouse" },
  { id: "sales_rep", label: "Sales rep" },
  { id: "customer", label: "Customer" },
  { id: "vendor", label: "Vendor" },
];

export type UserRow = {
  id: string;
  display_name: string;
  email: string;
  role: string;
  title_id: string | null;
  title: string | null;
  vendor_id: string | null;
  customer_id: string | null;
  vendor_name: string | null;
  customer_name: string | null;
  dashboard: "off" | "view";
  stock: Access;
  sales: Access;
  shipping: Access;
  production: Access;
};

export type UserTab = "all" | Role;

const USER_TABS: { id: UserTab; label: string }[] = [
  { id: "all", label: "All" },
  { id: "warehouse", label: "Warehouse" },
  { id: "sales_rep", label: "Sales rep" },
  { id: "admin", label: "Admin" },
  { id: "customer", label: "Customer" },
  { id: "vendor", label: "Vendor" },
];

const TAB_LABEL: Record<UserTab, string> = {
  all: "All",
  warehouse: "Warehouse",
  sales_rep: "Sales rep",
  admin: "Admin",
  customer: "Customer",
  vendor: "Vendor",
};

export function UsersTable({
  rows,
  tab,
  meId,
  titles,
  vendors,
  customers,
}: {
  rows: UserRow[];
  tab: UserTab;
  meId: string;
  titles: { id: string; name: string }[];
  vendors: { id: string; name: string }[];
  customers: { id: string; name: string }[];
}) {
  const shown = tab === "all" ? rows : rows.filter((row) => row.role === tab);
  const showRole = tab === "all";
  const showTitle = tab === "all" || tab === "warehouse";
  const showDuties = tab === "all" || tab === "warehouse";
  const party = tab === "all" ? "party" : tab === "customer" ? "customer" : tab === "vendor" ? "vendor" : null;
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <nav className="z-10 flex shrink-0 flex-wrap items-end gap-0.5 px-2" aria-label="Login type">
        {USER_TABS.map((choice) => {
          const on = choice.id === tab;
          return (
            <Link
              key={choice.id}
              href={choice.id === "all" ? "/users" : `/users?type=${choice.id}`}
              aria-current={on ? "page" : undefined}
              className={
                on
                  ? "relative z-10 -mb-px rounded-t-lg border border-b-0 border-stone-300 bg-white px-3 pb-2 pt-1.5 text-sm font-medium text-stone-900"
                  : "rounded-t-lg border border-transparent bg-stone-100 px-3 py-1.5 text-sm text-stone-600 hover:bg-stone-200"
              }
            >
              {choice.label}
            </Link>
          );
        })}
      </nav>
      {shown.length === 0 ? (
        <p className="pointer-events-none absolute left-6 top-14 z-10 text-sm text-stone-500">
          {tab === "all" ? "No logins." : `No ${TAB_LABEL[tab].toLowerCase()} logins.`}
        </p>
      ) : null}
      <FitList
        items={shown}
        getKey={(r) => r.id}
        stretch
        squareTopLeft={tab === "all"}
        thead={
          <thead>
            <tr className="text-stone-500">
              <th className="py-1">Name</th>
              <th>Email</th>
              {showRole ? <th>Role</th> : null}
              {showTitle ? <th>Title</th> : null}
              {showDuties ? (
                <>
                  <th>Dashboard</th>
                  <th>Stock</th>
                  <th>Sales</th>
                  <th>Shipping</th>
                  <th>Production</th>
                </>
              ) : null}
              {party === "party" ? <th>Party</th> : null}
              {party === "customer" ? <th>Customer</th> : null}
              {party === "vendor" ? <th>Vendor</th> : null}
              <th></th>
            </tr>
          </thead>
        }
        renderRow={(r) => (
          <UserEditRow
            row={r}
            meId={meId}
            showRole={showRole}
            showTitle={showTitle}
            showDuties={showDuties}
            party={party}
            titles={titles}
            vendors={vendors}
            customers={customers}
          />
        )}
      />
    </div>
  );
}

function RoleSelect({
  role,
  onChange,
  clearVendor,
  clearCustomer,
  block = false,
}: {
  role: string;
  onChange: (role: string) => void;
  clearVendor: () => void;
  clearCustomer: () => void;
  block?: boolean;
}) {
  return (
    <select
      className={`${block ? "mb-1 block" : ""} rounded border px-1 py-0.5`}
      value={role}
      aria-label="Role"
      onChange={(e) => {
        const next = e.target.value;
        onChange(next);
        if (next !== "vendor") clearVendor();
        if (next !== "customer") clearCustomer();
      }}
    >
      {ROLES.map((choice) => (
        <option key={choice.id} value={choice.id}>
          {choice.label}
        </option>
      ))}
    </select>
  );
}

function partyLabel(row: UserRow) {
  if (row.role === "vendor") return row.vendor_name ?? "—";
  if (row.role === "customer") return row.customer_name ?? "—";
  return "—";
}

function UserEditRow({
  row,
  meId,
  showRole,
  showTitle,
  showDuties,
  party,
  titles,
  vendors,
  customers,
}: {
  row: UserRow;
  meId: string;
  showRole: boolean;
  showTitle: boolean;
  showDuties: boolean;
  party: "party" | "customer" | "vendor" | null;
  titles: { id: string; name: string }[];
  vendors: { id: string; name: string }[];
  customers: { id: string; name: string }[];
}) {
  const [name, setName] = useState(row.display_name);
  const [email, setEmail] = useState(row.email);
  const [password, setPassword] = useState("");
  const [role, setRole] = useState(row.role);
  const [titleId, setTitleId] = useState(row.title_id ?? "");
  const [vendorId, setVendorId] = useState(row.vendor_id ?? "");
  const [customerId, setCustomerId] = useState(row.customer_id ?? "");
  const [dashboard, setDashboard] = useState<"off" | "view">(row.dashboard);
  const [stock, setStock] = useState<Access>(row.stock);
  const [sales, setSales] = useState<Access>(row.sales);
  const [shipping, setShipping] = useState<Access>(row.shipping);
  const [production, setProduction] = useState<Access>(row.production);
  const duties: Record<(typeof DUTIES)[number], Access> = { stock, sales, shipping, production };
  const setDuty = {
    stock: setStock,
    sales: setSales,
    shipping: setShipping,
    production: setProduction,
  };
  const [, start] = useTransition();
  const [job, setJob] = useState<null | "save" | "delete">(null);
  const [err, setErr] = useState<string | null>(null);
  const list = useList();

  const dirty =
    name !== row.display_name ||
    email !== row.email ||
    password !== "" ||
    role !== row.role ||
    titleId !== (row.title_id ?? "") ||
    vendorId !== (row.vendor_id ?? "") ||
    customerId !== (row.customer_id ?? "") ||
    dashboard !== row.dashboard ||
    stock !== row.stock ||
    sales !== row.sales ||
    shipping !== row.shipping ||
    production !== row.production;

  function persist() {
    return new Promise<boolean>((resolve) => {
      setJob("save");
      start(async () => {
        try {
          const message = await updateProfile(row.id, {
            display_name: name,
            email,
            previous_email: row.email,
            password,
            role,
            title_id: titleId,
            vendor_id: vendorId,
            customer_id: customerId,
            dashboard,
            stock,
            sales,
            shipping,
            production,
          });
          if (message) {
            setErr(message);
            resolve(false);
          } else {
            setErr(null);
            setPassword("");
            list.finishEdit(row.id);
            resolve(true);
          }
        } finally {
          setJob(null);
        }
      });
    });
  }

  const { editing, requestEdit, requestCancel } = useListRow(row.id, {
    dirty,
    revert: () => {
      setName(row.display_name);
      setEmail(row.email);
      setPassword("");
      setRole(row.role);
      setTitleId(row.title_id ?? "");
      setVendorId(row.vendor_id ?? "");
      setCustomerId(row.customer_id ?? "");
      setDashboard(row.dashboard);
      setStock(row.stock);
      setSales(row.sales);
      setShipping(row.shipping);
      setProduction(row.production);
      setErr(null);
    },
    save: persist,
  });

  return (
    <SelectableRow id={row.id}>
      <td className="py-1.5">
        {editing ? (
          <input
            className="rounded border px-1 py-0.5"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="Name"
          />
        ) : (
          row.display_name
        )}
      </td>
      <td>
        {editing ? (
          <input
            type="email"
            className="rounded border px-1 py-0.5"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-label="Email"
            autoComplete="off"
          />
        ) : (
          row.email || "—"
        )}
      </td>
      {showRole ? (
        <td>
          {editing ? (
            <RoleSelect role={role} onChange={setRole} clearVendor={() => setVendorId("")} clearCustomer={() => setCustomerId("")} />
          ) : (
            ROLES.find((r) => r.id === row.role)?.label ?? row.role
          )}
        </td>
      ) : null}
      {showTitle ? (
      <td>
        {role === "warehouse" ? (
          editing ? (
            <ComboBox
              allowEmpty
              aria-label="Title"
              placeholder="Title"
              className="w-36 rounded border px-1 py-0.5"
              value={titleId}
              onChange={setTitleId}
              options={titles.map((title) => ({ id: title.id, label: title.name }))}
            />
          ) : (
            row.title || "—"
          )
        ) : (
          "—"
        )}
      </td>
      ) : null}
      {showDuties ? (
        <td>
          {role === "warehouse" ? (
            editing ? (
              <select
                aria-label="Dashboard"
                className="rounded border px-1 py-0.5"
                value={dashboard}
                onChange={(e) => setDashboard(e.target.value === "view" ? "view" : "off")}
              >
                {DASHBOARD.map((choice) => (
                  <option key={choice.id} value={choice.id}>
                    {choice.label}
                  </option>
                ))}
              </select>
            ) : (
              DASHBOARD.find((choice) => choice.id === dashboard)?.label
            )
          ) : (
            "—"
          )}
        </td>
      ) : null}
      {showDuties
        ? DUTIES.map((duty) => (
        <td key={duty}>
          {role === "warehouse" ? (
            editing ? (
              <select
                aria-label={duty}
                className="rounded border px-1 py-0.5"
                value={duties[duty]}
                onChange={(e) => setDuty[duty](e.target.value as Access)}
              >
                {ACCESS.map((choice) => (
                  <option key={choice.id} value={choice.id}>
                    {choice.label}
                  </option>
                ))}
              </select>
            ) : (
              ACCESS.find((choice) => choice.id === row[duty])?.label
            )
          ) : (
            "—"
          )}
        </td>
      ))
        : null}
      {party ? (
      <td>
        {editing && role === "vendor" ? (
          <ComboBox
            placeholder="Vendor"
            value={vendorId}
            onChange={setVendorId}
            options={vendors.map((v) => ({ id: v.id, label: v.name }))}
          />
        ) : editing && role === "customer" ? (
          <ComboBox
            allowEmpty
            placeholder="Customer"
            value={customerId}
            onChange={setCustomerId}
            options={customers.map((c) => ({ id: c.id, label: c.name }))}
          />
        ) : (
          partyLabel({ ...row, role, vendor_id: vendorId || null, customer_id: customerId || null })
        )}
      </td>
      ) : null}
      <td className="py-1">
        {editing && !showRole ? (
          <RoleSelect
            block
            role={role}
            onChange={setRole}
            clearVendor={() => setVendorId("")}
            clearCustomer={() => setCustomerId("")}
          />
        ) : null}
        {editing && !party && role === "vendor" ? (
          <ComboBox
            placeholder="Vendor"
            value={vendorId}
            onChange={setVendorId}
            options={vendors.map((v) => ({ id: v.id, label: v.name }))}
          />
        ) : null}
        {editing && !party && role === "customer" ? (
          <ComboBox
            allowEmpty
            placeholder="Customer"
            value={customerId}
            onChange={setCustomerId}
            options={customers.map((c) => ({ id: c.id, label: c.name }))}
          />
        ) : null}
        <RowButtons
          editing={editing}
          dirty={dirty}
          saving={job === "save"}
          deleting={job === "delete"}
          onEdit={requestEdit}
          onSave={() => void persist()}
          onCancel={requestCancel}
          onDelete={
            row.id === meId
              ? undefined
              : () => {
                  if (!confirm(`Delete ${row.display_name}? This login will not be able to sign in.`)) return;
                  setJob("delete");
                  start(async () => {
                    try {
                      const message = await deleteLogin(row.id);
                      if (message) setErr(message);
                    } finally {
                      setJob(null);
                    }
                  });
                }
          }
        />
        {editing ? (
          <input
            type="password"
            className="mt-1 w-28 rounded border px-1 py-0.5"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-label="New password"
            placeholder="New password"
            autoComplete="new-password"
          />
        ) : null}
        {err ? <DismissNote onDismiss={() => setErr(null)}>{err}</DismissNote> : null}
      </td>
    </SelectableRow>
  );
}
