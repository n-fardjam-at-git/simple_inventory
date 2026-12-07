"use client";

import { useEffect, type ReactNode } from "react";
import { DismissNote } from "@/components/DismissNote";
import { SysFolder, SysFolderOpen, SysStop } from "@/components/icons/SysImages";
import { EmptyDetails } from "@/components/list/EmptyDetails";
import { FitList } from "@/components/list/FitList";
import { RowButtons, SelectableRow, useList } from "@/components/list/ListTable";
import type { CustomerRow } from "./CustomersTable";

export type CustomerAddress = {
  id: string;
  customer_id: string;
  address_type: string;
  location_name: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  region: string | null;
  postal_code: string | null;
  country: string | null;
};

function line(...parts: (string | null | undefined)[]) {
  const text = parts
    .map((part) => (part ?? "").trim())
    .filter(Boolean)
    .join(", ");
  return text || null;
}

function combinedAddress(address: CustomerAddress) {
  return (
    line(
      address.address_line1,
      address.address_line2,
      line(address.city, address.region),
      address.postal_code,
      address.country,
    ) ?? ""
  );
}

function termsText(customer: CustomerRow) {
  if (!customer.term) return "—";
  if (customer.days_due == null) return customer.term;
  const days = customer.days_due === 1 ? "1 day" : `${customer.days_due} days`;
  return `${customer.term} · ${days}`;
}

export function CustomerDetailsPanel({
  customer,
  addresses,
  canEdit,
  deleting,
  deleteError,
  onDismissDeleteError,
  onOpenAddresses,
  onEdit,
  onDelete,
  onAddressSelect,
}: {
  customer: CustomerRow | null;
  addresses: CustomerAddress[];
  canEdit: boolean;
  deleting: boolean;
  deleteError: string | null;
  onDismissDeleteError: () => void;
  onOpenAddresses: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onAddressSelect: (id: string | null) => void;
}) {
  return (
    <div className="flex min-h-0 w-1/2 min-w-0 flex-col overflow-hidden rounded-lg border border-stone-300 bg-white p-3">
      {customer ? (
        <>
          <div className="shrink-0 border-b border-stone-300 pb-1">
            <h2 className="flex h-[34px] min-w-0 items-center text-sm leading-5">
              <span className="min-w-0 truncate font-medium text-stone-900">{customer.company_name}</span>
              <span className="shrink-0 font-normal text-stone-500"> · Account {customer.account_no}</span>
            </h2>
            {canEdit ? (
              <div className="mt-1 flex h-[34px] items-center justify-end">
                <RowButtons
                  editing={false}
                  dirty={false}
                  deleting={deleting}
                  onEdit={onEdit}
                  onSave={() => {}}
                  onCancel={() => {}}
                  onDelete={onDelete}
                />
              </div>
            ) : null}
          </div>
          {deleteError ? (
            <DismissNote className="mt-3 text-xs text-red-700" onDismiss={onDismissDeleteError}>
              {deleteError}
            </DismissNote>
          ) : null}
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto pt-3 [&>*]:shrink-0">
            <Section cols={4}>
              <Fact label="Account" value={String(customer.account_no)} />
              <Fact label="Sage" value={customer.account_number || "—"} />
              <Fact
                label="Status"
                value={customer.is_active ? "Active" : "Inactive"}
                mark={
                  customer.do_not_ship ? (
                    <span className="inline-flex h-5 w-5 [&_svg]:h-5 [&_svg]:w-5">
                      <SysStop />
                    </span>
                  ) : null
                }
              />
              <Fact label="Terms" value={termsText(customer)} />
            </Section>
            <Section title="Contact" cols={3}>
              <Fact label="Business name" value={customer.business_name} />
              <Fact label="Sales rep" value={customer.sales_rep_name || "—"} />
              <Fact label="Contact" value={customer.contact || "—"} />
              <Fact label="Email" value={customer.email || "—"} />
              <Fact label="Phone" value={customer.phone || "—"} />
              <Fact label="Cell phone" value={customer.cell_phone || "—"} />
            </Section>
            <Section title="Notes" fill>
              <p className="whitespace-pre-wrap text-[13px] text-stone-900">{customer.notes || "—"}</p>
            </Section>
            <section className="flex min-h-36 flex-[2] flex-col overflow-hidden rounded-md border border-stone-300 bg-stone-50 !shrink">
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-stone-300 bg-stone-200 px-3 py-1">
                <h3 className="text-xs font-semibold text-stone-800">Addresses</h3>
                <button
                  type="button"
                  className="group inline-flex h-7 cursor-pointer items-center text-stone-600 hover:text-stone-900 [&_svg]:h-7 [&_svg]:w-7"
                  aria-label="Open addresses"
                  title="Open addresses"
                  onClick={onOpenAddresses}
                >
                  <SysFolder className="block group-hover:hidden" />
                  <SysFolderOpen className="hidden group-hover:block" />
                </button>
              </div>
              <div className="min-h-0 flex-1 bg-white p-2">
                <FitList
                  items={addresses}
                  getKey={(address) => address.id}
                  stretch
                  thead={
                    <thead>
                      <AddressSelectionBridge onSelect={onAddressSelect} />
                      <tr className="text-stone-500">
                        <th className="py-1">Location name</th>
                        <th>Type</th>
                        <th>Address</th>
                      </tr>
                    </thead>
                  }
                  renderRow={(address) => (
                    <SelectableRow id={address.id}>
                      <td className="py-1.5">{address.location_name || "—"}</td>
                      <td>{address.address_type}</td>
                      <td>{combinedAddress(address) || "—"}</td>
                    </SelectableRow>
                  )}
                />
              </div>
            </section>
          </div>
        </>
      ) : (
        <EmptyDetails src="/landing/customers.jpg" label="Select a customer." />
      )}
    </div>
  );
}

function AddressSelectionBridge({ onSelect }: { onSelect: (id: string | null) => void }) {
  const { selectedId } = useList();
  useEffect(() => {
    onSelect(selectedId);
  }, [onSelect, selectedId]);
  return null;
}

const GROUP = "overflow-hidden rounded-md border border-stone-300 bg-stone-50";

function Section({
  title,
  cols,
  fill = false,
  children,
}: {
  title?: string;
  cols?: 3 | 4;
  fill?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={fill ? `${GROUP} flex min-h-16 flex-1 flex-col !shrink` : GROUP}>
      {title ? (
        <h3 className="border-b border-stone-300 bg-stone-200 px-3 py-1 text-xs font-semibold text-stone-800">
          {title}
        </h3>
      ) : null}
      <div className={fill ? "min-h-0 flex-1 px-3 py-2" : "px-3 py-2"}>
        {cols ? (
          <dl className={`grid gap-x-3 gap-y-1.5 ${cols === 4 ? "grid-cols-4" : "grid-cols-3"}`}>{children}</dl>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

function Fact({ label, value, mark }: { label: string; value: string; mark?: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-stone-500">{label}</dt>
      <dd className="flex items-center gap-1.5 text-[13px] break-words text-stone-900">
        <span className="min-w-0">{value}</span>
        {mark}
      </dd>
    </div>
  );
}
