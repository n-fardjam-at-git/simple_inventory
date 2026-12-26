"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { DismissNote } from "@/components/DismissNote";
import { useRef, useState, useTransition } from "react";
import { SelectableRow, RowButtons, useList, useListRow } from "@/components/list/ListTable";
import { FitList } from "@/components/list/FitList";
import { Btn } from "@/components/ui";
import { createLogin, deleteLogin, updateProfile } from "./actions";
import { blankUser, UserCard, valuesFromRow, type TitleChoice, type UserCardValues } from "./UserCard";
import type { Access, Role } from "@/lib/staff-duty";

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
  title_ids: string[];
  title: string | null;
  titleHint: string | null;
  vendor_id: string | null;
  customer_id: string | null;
  vendor_name: string | null;
  customer_name: string | null;
  dashboard: "off" | "view";
  stock: Access;
  sales: Access;
  shipping: Access;
  accounting: Access;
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

function partyLabel(row: UserRow) {
  if (row.role === "vendor") return row.vendor_name ?? "—";
  if (row.role === "customer") return row.customer_name ?? "—";
  return "—";
}

function loginForm(values: UserCardValues) {
  const formData = new FormData();
  formData.set("display_name", values.display_name);
  formData.set("email", values.email);
  formData.set("password", values.password);
  formData.set("role", values.role);
  for (const id of values.title_ids) formData.append("title_id", id);
  formData.set("vendor_id", values.vendor_id);
  formData.set("customer_id", values.customer_id);
  formData.set("dashboard", values.dashboard);
  formData.set("stock", values.stock);
  formData.set("sales", values.sales);
  formData.set("shipping", values.shipping);
  formData.set("accounting", values.accounting);
  formData.set("production", values.production);
  return formData;
}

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
  titles: TitleChoice[];
  vendors: { id: string; name: string }[];
  customers: { id: string; name: string }[];
}) {
  const router = useRouter();
  const shown = tab === "all" ? rows : rows.filter((row) => row.role === tab);
  const showRole = tab === "all";
  const showTitle = tab === "all" || tab === "warehouse";
  const showDuties = tab === "all" || tab === "warehouse";
  const party = tab === "all" ? "party" : tab === "customer" ? "customer" : tab === "vendor" ? "vendor" : null;
  const fixedRole = tab === "all" ? null : tab;
  const [adding, setAdding] = useState(false);
  const openAddRef = useRef<() => void>(() => {});

  return (
    <div className="relative flex min-h-0 flex-1 flex-col gap-3">
      <div className="shrink-0">
        <Btn type="button" onClick={() => openAddRef.current()}>
          Add
        </Btn>
      </div>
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
        <p className="pointer-events-none absolute left-6 top-24 z-10 text-sm text-stone-500">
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
            <AddBridge
              onOpen={() => setAdding(true)}
              openRef={openAddRef}
            />
            <tr className="text-stone-500">
              <th className="py-1">Name</th>
              <th>Email</th>
              {showRole ? <th>Role</th> : null}
              {showTitle ? <th>Titles</th> : null}
              {showDuties ? (
                <>
                  <th>Dashboard</th>
                  <th>Stock</th>
                  <th>Sales</th>
                  <th>Shipping</th>
                  <th>Accounting</th>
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
          <UserRowView
            row={r}
            meId={meId}
            showRole={showRole}
            showTitle={showTitle}
            showDuties={showDuties}
            party={party}
            fixedRole={fixedRole}
            titles={titles}
            vendors={vendors}
            customers={customers}
          />
        )}
      />
      {adding ? (
        <UserCard
          title="New login"
          initial={blankUser(fixedRole ?? "warehouse")}
          adding
          fixedRole={fixedRole}
          titles={titles}
          vendors={vendors}
          customers={customers}
          onDirtyChange={() => {}}
          onCancel={() => setAdding(false)}
          onSubmit={async (values) => {
            const message = await createLogin(loginForm(values));
            if (message) return message;
            setAdding(false);
            router.refresh();
            return null;
          }}
        />
      ) : null}
    </div>
  );
}

function AddBridge({
  onOpen,
  openRef,
}: {
  onOpen: () => void;
  openRef: { current: () => void };
}) {
  const list = useList();
  openRef.current = () => list.tryLeave(onOpen);
  return null;
}

function UserRowView({
  row,
  meId,
  showRole,
  showTitle,
  showDuties,
  party,
  fixedRole,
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
  fixedRole: Role | null;
  titles: TitleChoice[];
  vendors: { id: string; name: string }[];
  customers: { id: string; name: string }[];
}) {
  const router = useRouter();
  const persistRef = useRef<() => Promise<boolean>>(async () => false);
  const [popupDirty, setPopupDirty] = useState(false);
  const [, start] = useTransition();
  const [deleting, setDeleting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const { editing, requestEdit, requestCancel, finishEdit } = useListRow(row.id, {
    dirty: popupDirty,
    revert: () => setPopupDirty(false),
    save: () => persistRef.current(),
  });

  return (
    <SelectableRow id={row.id}>
      <td className="py-1.5">{row.display_name}</td>
      <td>{row.email || "—"}</td>
      {showRole ? <td>{ROLES.find((r) => r.id === row.role)?.label ?? row.role}</td> : null}
      {showTitle ? (
        <td title={row.role === "warehouse" ? row.titleHint || undefined : undefined}>
          {row.role === "warehouse" ? row.title || "—" : "—"}
        </td>
      ) : null}
      {showDuties ? (
        <td>
          {row.role === "warehouse"
            ? (DASHBOARD.find((choice) => choice.id === row.dashboard)?.label ?? "—")
            : "—"}
        </td>
      ) : null}
      {showDuties
        ? (["stock", "sales", "shipping", "accounting", "production"] as const).map((duty) => (
            <td key={duty}>
              {row.role === "warehouse"
                ? (ACCESS.find((choice) => choice.id === row[duty])?.label ?? "—")
                : "—"}
            </td>
          ))
        : null}
      {party ? <td>{partyLabel(row)}</td> : null}
      <td className="py-1">
        <RowButtons
          editing={false}
          dirty={false}
          deleting={deleting}
          onEdit={requestEdit}
          onSave={() => {}}
          onCancel={() => {}}
          onDelete={
            row.id === meId
              ? undefined
              : () => {
                  if (!confirm(`Delete ${row.display_name}? This login will not be able to sign in.`)) {
                    return;
                  }
                  setDeleting(true);
                  start(async () => {
                    try {
                      const message = await deleteLogin(row.id);
                      if (message) setErr(message);
                    } finally {
                      setDeleting(false);
                    }
                  });
                }
          }
        />
        {err ? <DismissNote onDismiss={() => setErr(null)}>{err}</DismissNote> : null}
        {editing ? (
          <UserCard
            title={row.display_name}
            initial={valuesFromRow(row)}
            adding={false}
            fixedRole={fixedRole}
            titles={titles}
            vendors={vendors}
            customers={customers}
            persistRef={persistRef}
            onDirtyChange={setPopupDirty}
            onCancel={requestCancel}
            onSubmit={async (values) => {
              const message = await updateProfile(row.id, {
                display_name: values.display_name,
                email: values.email,
                previous_email: row.email,
                password: values.password,
                role: values.role,
                title_ids: values.role === "warehouse" ? values.title_ids : [],
                vendor_id: values.vendor_id,
                customer_id: values.customer_id,
                dashboard: values.dashboard,
                stock: values.stock,
                sales: values.sales,
                shipping: values.shipping,
                accounting: values.accounting,
                production: values.production,
              });
              if (message) return message;
              setPopupDirty(false);
              finishEdit();
              router.refresh();
              return null;
            }}
          />
        ) : null}
      </td>
    </SelectableRow>
  );
}
