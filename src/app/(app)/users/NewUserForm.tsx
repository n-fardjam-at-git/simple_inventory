"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Btn } from "@/components/ui";
import { AddForm } from "@/components/AddForm";
import { ComboBox } from "@/components/ComboBox";
import { DismissNote } from "@/components/DismissNote";
import type { Access, Role } from "@/lib/auth";
import { createLogin } from "./actions";

const ROLES: { id: Role; label: string }[] = [
  { id: "warehouse", label: "Warehouse" },
  { id: "admin", label: "Admin" },
  { id: "sales_rep", label: "Sales rep" },
  { id: "customer", label: "Customer" },
  { id: "vendor", label: "Vendor" },
];

const DASHBOARD = [
  ["off", "Off"],
  ["view", "View"],
] as const;

const DUTIES = [
  ["stock", "Stock"],
  ["sales", "Sales"],
  ["shipping", "Shipping"],
  ["production", "Production"],
] as const;

const ACCESS: { id: Access; label: string }[] = [
  { id: "off", label: "Off" },
  { id: "view", label: "View" },
  { id: "edit", label: "Edit" },
];

export function NewUserForm({
  fixedRole,
  titles,
  vendors,
  customers,
}: {
  /** Set by the selected tab. All leaves the role open. */
  fixedRole: Role | null;
  titles: { id: string; name: string }[];
  vendors: { id: string; name: string }[];
  customers: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<Role>(fixedRole ?? "warehouse");
  const role = fixedRole ?? picked;
  const [err, setErr] = useState<string | null>(null);

  return (
    <AddForm
      action={async (formData) => {
        const message = await createLogin(formData);
        if (typeof message === "string" && message) {
          setErr(message);
          return message;
        }
        setErr(null);
        if (!fixedRole) setPicked("warehouse");
        router.refresh();
      }}
      className="flex shrink-0 flex-col gap-2 text-sm"
    >
      <div className="flex flex-wrap items-center gap-2">
      <input
        name="display_name"
        required
        aria-label="Name"
        placeholder="Name"
        className="rounded border px-2 py-1"
      />
      <input
        name="email"
        type="email"
        required
        aria-label="Email"
        placeholder="Email"
        autoComplete="off"
        className="rounded border px-2 py-1"
      />
      <input
        name="password"
        type="password"
        required
        minLength={8}
        aria-label="Password"
        placeholder="Password"
        autoComplete="new-password"
        className="rounded border px-2 py-1"
      />
      {fixedRole ? (
        <input type="hidden" name="role" value={fixedRole} />
      ) : (
        <select
          name="role"
          aria-label="Role"
          className="rounded border px-2 py-1"
          value={picked}
          onChange={(e) => setPicked(e.target.value as Role)}
        >
          {ROLES.map((choice) => (
            <option key={choice.id} value={choice.id}>
              {choice.label}
            </option>
          ))}
        </select>
      )}
      {role === "warehouse" ? (
        <ComboBox
          allowEmpty
          name="title_id"
          aria-label="Title"
          placeholder="Title"
          className="w-36 rounded border px-1 py-0.5"
          options={titles.map((title) => ({ id: title.id, label: title.name }))}
        />
      ) : null}
      {role === "vendor" ? (
        <ComboBox
          name="vendor_id"
          required
          aria-label="Vendor"
          placeholder="Vendor"
          options={vendors.map((vendor) => ({ id: vendor.id, label: vendor.name }))}
        />
      ) : null}
      {role === "customer" ? (
        <ComboBox
          allowEmpty
          name="customer_id"
          aria-label="Customer"
          placeholder="Customer"
          options={customers.map((customer) => ({ id: customer.id, label: customer.name }))}
        />
      ) : null}
      {role === "warehouse" ? null : <Btn type="submit">Add</Btn>}
      </div>
      {role === "warehouse" ? (
        <div className="flex flex-wrap items-center gap-2">
          <select name="dashboard" aria-label="Dashboard" defaultValue="view" className="rounded border px-1 py-1">
            {DASHBOARD.map(([id, label]) => (
              <option key={id} value={id}>
                Dashboard {label}
              </option>
            ))}
          </select>
          {DUTIES.map(([id, label]) => (
            <select
              key={id}
              name={id}
              aria-label={label}
              defaultValue="off"
              className="rounded border px-1 py-1"
            >
              {ACCESS.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {label} {choice.label}
                </option>
              ))}
            </select>
          ))}
          <Btn type="submit">Add</Btn>
        </div>
      ) : null}
      {err ? <DismissNote onDismiss={() => setErr(null)}>{err}</DismissNote> : null}
    </AddForm>
  );
}
