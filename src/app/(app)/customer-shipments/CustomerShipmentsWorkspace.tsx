"use client";

import { useMemo, useState } from "react";
import { FitPage } from "@/components/list/FitList";
import { onNamedTabClick } from "@/components/layout/MainNav";
import { ComboBox } from "@/components/ComboBox";
import { DockedFilterPanel, filterToggleClass } from "@/components/filter/DockedFilterPanel";
import { FilterClear } from "@/components/filter/FilterClear";
import { PageTitle } from "@/components/ui";
import { customerPickLabel } from "@/lib/customer";
import {
  accountingStatusRank,
  isOpenShipment,
  SHIPMENT_STATUS,
  shipmentStatusLabel,
} from "@/lib/customer-shipment";
import {
  CustomerShipmentsTable,
  type CustomerShipmentRow,
  type ShipmentPicker,
} from "./CustomerShipmentsTable";
import { NewShipmentForm, type ShipmentCustomer } from "./NewShipmentForm";
import {
  ShipmentProductsPanel,
  type ShipmentChargeChoice,
  type ShipmentLine,
  type ShipmentOrderChoice,
} from "./ShipmentProductsPanel";

type Filters = {
  shipmentNo: string;
  customerId: string;
  orderNo: string;
  /** "open" is the base. "all" keeps every shipment. A stage keeps that status. */
  status: string;
  priorityId: string;
  pickerId: string;
  dateFrom: string;
  dateTo: string;
  trackingNo: string;
};

/** The list opens here. Reset returns here, with Open on. */
const BASE: Filters = {
  shipmentNo: "",
  customerId: "",
  orderNo: "",
  status: "open",
  priorityId: "",
  pickerId: "",
  dateFrom: "",
  dateTo: "",
  trackingNo: "",
};

const field = "w-full rounded border py-1 pr-6 pl-2";

function filtersActive(filters: Filters) {
  return (Object.entries(filters) as [keyof Filters, string][]).some(([key, value]) =>
    key === "status" ? value !== "open" : value.trim() !== "",
  );
}

function contains(hay: string | null | undefined, needle: string) {
  const q = needle.trim().toLocaleLowerCase("en");
  if (!q) return true;
  return (hay ?? "").toLocaleLowerCase("en").includes(q);
}

function applyFilters(rows: CustomerShipmentRow[], filters: Filters) {
  const orderNo = filters.orderNo.trim().toLocaleLowerCase("en");
  return rows.filter((row) => {
    if (!contains(String(row.shipment_no), filters.shipmentNo)) return false;
    if (filters.customerId && row.customer_id !== filters.customerId) return false;
    if (orderNo && !row.orders.some((no) => String(no).toLocaleLowerCase("en").includes(orderNo))) {
      return false;
    }
    if (filters.status === "open" && !isOpenShipment(row.status)) return false;
    if (filters.status && filters.status !== "open" && filters.status !== "all" && row.status !== filters.status) {
      return false;
    }
    if (filters.priorityId && row.priority_id !== filters.priorityId) return false;
    if (filters.pickerId && row.picker_id !== filters.pickerId) return false;
    if (filters.dateFrom && (!row.created_date || row.created_date < filters.dateFrom)) return false;
    if (filters.dateTo && (!row.created_date || row.created_date > filters.dateTo)) return false;
    if (!contains(row.tracking_no, filters.trackingNo)) return false;
    return true;
  });
}

export function CustomerShipmentsWorkspace({
  rows,
  lines,
  focusId = null,
  canWrite,
  canShip,
  canPurge = false,
  title = "Customer shipments",
  basePath = "/customer-shipments",
  accounting = false,
  customers,
  priorities,
  pickers,
  orders,
  charges,
  terms = [],
  methods = [],
  salesReps = [],
}: {
  rows: CustomerShipmentRow[];
  lines: ShipmentLine[];
  /** The shipment to select when the page opens (from the pick list). */
  focusId?: string | null;
  /** Admin and warehouse. A sales rep only reads. */
  canWrite: boolean;
  /** Admin, or warehouse with Shipping at Edit and the Accounting title. */
  canShip: boolean;
  /** Admin on Accounting shipments. */
  canPurge?: boolean;
  title?: string;
  /** List and shipment links. Accounting shipments uses its own path. */
  basePath?: string;
  /** Accounting shipments: packing list and invoice only, and Ship beside Boxed & Ready. */
  accounting?: boolean;
  customers: ShipmentCustomer[];
  priorities: { id: string; name: string }[];
  pickers: ShipmentPicker[];
  orders: ShipmentOrderChoice[];
  charges: ShipmentChargeChoice[];
  terms?: string[];
  methods?: { id: string; label: string; active: boolean }[];
  salesReps?: { id: string; label: string }[];
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [byPriority, setByPriority] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState<Filters>(BASE);
  const [applied, setApplied] = useState<Filters>(BASE);
  const [comboKey, setComboKey] = useState(0);
  const [listFocusId, setListFocusId] = useState<string | null>(focusId);
  const [focusNonce, setFocusNonce] = useState(focusId ? 1 : 0);
  const filtered = useMemo(() => applyFilters(rows, applied), [rows, applied]);
  const isFiltered = filtersActive(applied);
  const shipmentNoEntered = Boolean(draft.shipmentNo.trim());
  const orderNoEntered = Boolean(draft.orderNo.trim());
  const shown = useMemo(() => {
    if (byPriority) {
      return [...filtered].sort(
        (a, b) =>
          (a.priority_sort ?? 9999) - (b.priority_sort ?? 9999) || b.shipment_no - a.shipment_no,
      );
    }
    if (!accounting) return filtered;
    return [...filtered].sort(
      (a, b) =>
        accountingStatusRank(a.status) - accountingStatusRank(b.status) ||
        b.shipment_no - a.shipment_no,
    );
  }, [filtered, byPriority, accounting]);
  const shipment = shown.find((row) => row.id === openId) ?? null;
  const customerOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: { id: string; label: string }[] = [];
    for (const customer of customers) {
      seen.add(customer.id);
      options.push({ id: customer.id, label: customerPickLabel(customer) });
    }
    for (const row of rows) {
      if (seen.has(row.customer_id)) continue;
      seen.add(row.customer_id);
      options.push({
        id: row.customer_id,
        label: customerPickLabel({
          account_no: row.account_no ?? 0,
          company_name: row.customer,
          account_number: row.account,
        }),
      });
    }
    return options.sort((a, b) => a.label.localeCompare(b.label, "en", { sensitivity: "base" }));
  }, [customers, rows]);
  const pickerOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: { id: string; label: string }[] = [];
    for (const person of pickers) {
      seen.add(person.id);
      options.push({ id: person.id, label: person.label });
    }
    for (const row of rows) {
      if (!row.picker_id || seen.has(row.picker_id)) continue;
      seen.add(row.picker_id);
      options.push({ id: row.picker_id, label: row.picker || "Staff" });
    }
    return options.sort((a, b) => a.label.localeCompare(b.label, "en", { sensitivity: "base" }));
  }, [pickers, rows]);

  function reset() {
    setDraft(BASE);
    setApplied(BASE);
    setComboKey((key) => key + 1);
  }

  function findByShipmentNo() {
    const text = draft.shipmentNo.trim().toLocaleLowerCase("en");
    if (!text) return;
    const row = shown.find((item) => String(item.shipment_no).toLocaleLowerCase("en") === text);
    if (!row) return;
    setListFocusId(row.id);
    setFocusNonce((nonce) => nonce + 1);
    setFilterOpen(false);
  }

  function findByOrderNo() {
    const text = draft.orderNo.trim().toLocaleLowerCase("en");
    if (!text) return;
    const row = shown.find((item) => item.orders.some((no) => String(no) === text));
    if (!row) return;
    setListFocusId(row.id);
    setFocusNonce((nonce) => nonce + 1);
    setFilterOpen(false);
  }

  return (
    <>
      <FitPage>
        <PageTitle
          title={title}
          className={applied.status === "open" ? "mb-2" : "mb-6"}
          actions={
            <div className="flex items-center gap-2">
              <span className="text-sm text-stone-600">Sort by priority</span>
              <div className="inline-flex overflow-hidden rounded border border-stone-300 bg-white">
                <button
                  type="button"
                  className={`px-2.5 py-1.5 text-sm leading-none ${
                    byPriority ? "bg-stone-900 text-white" : "text-stone-800 hover:bg-stone-50"
                  }`}
                  aria-label="Sort by priority, most urgent first"
                  title="Most urgent first"
                  onClick={() => setByPriority(true)}
                >
                  ↑
                </button>
                {byPriority ? (
                  <button
                    type="button"
                    className="border-l border-stone-300 px-2.5 py-1.5 text-sm leading-none text-stone-800 hover:bg-stone-50"
                    aria-label="Clear sort"
                    title={accounting ? "Back to status" : "Clear"}
                    onClick={() => setByPriority(false)}
                  >
                    ×
                  </button>
                ) : null}
              </div>
              <button
                type="button"
                className={filterToggleClass(isFiltered)}
                onClick={() => setFilterOpen(true)}
              >
                {isFiltered ? "Filtered" : "Filter"}
              </button>
            </div>
          }
        />
        {applied.status === "open" ? (
          <p className="mb-4 shrink-0 text-sm text-stone-600">Only open shipments are shown.</p>
        ) : null}
        {canWrite || !accounting ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {canWrite ? <NewShipmentForm customers={customers} /> : null}
            {!accounting ? (
              <a
                href="/picking-board"
                target="_blank"
                rel="noreferrer"
                className="rounded bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-800"
                onClick={(event) => onNamedTabClick(event, "/picking-board")}
              >
                Picking & shipment Board
              </a>
            ) : null}
          </div>
        ) : null}
        <CustomerShipmentsTable
          rows={shown}
          lines={lines}
          priorities={priorities}
          focusId={listFocusId}
          focusNonce={focusNonce}
          canWrite={canWrite}
          canShip={canShip}
          canPurge={canPurge}
          basePath={basePath}
          accounting={accounting}
          pickers={pickers}
          terms={terms}
          methods={methods}
          salesReps={salesReps}
          onOpen={setOpenId}
        />
      </FitPage>
      <ShipmentProductsPanel
        open={shipment != null}
        onClose={() => setOpenId(null)}
        shipment={shipment}
        lines={lines.filter((line) => line.customer_shipment_id === openId)}
        canWrite={canWrite}
        canCharge={accounting && canShip && shipment?.status !== "canceled"}
        orders={orders}
        charges={charges}
      />
      <DockedFilterPanel
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        onApply={() => setApplied(draft)}
        onReset={reset}
        comboKey={comboKey}
      >
        <label className="block">
          <span className="mb-1 block text-stone-500">Shipment no</span>
          <FilterClear
            goVisible={shipmentNoEntered}
            onGo={findByShipmentNo}
            onClear={() => setDraft((current) => ({ ...current, shipmentNo: "" }))}
          >
            <input
              className={`w-full rounded border py-1 pl-2 ${shipmentNoEntered ? "pr-10" : "pr-6"}`}
              value={draft.shipmentNo}
              onChange={(e) => setDraft((current) => ({ ...current, shipmentNo: e.target.value }))}
            />
          </FilterClear>
        </label>
        <label className="block">
          <span className="mb-1 block text-stone-500">Customer</span>
          <FilterClear onClear={() => setDraft((current) => ({ ...current, customerId: "" }))}>
            <ComboBox
              allowEmpty
              placeholder="Customer"
              className={field}
              value={draft.customerId}
              onChange={(id) => setDraft((current) => ({ ...current, customerId: id }))}
              options={customerOptions}
            />
          </FilterClear>
        </label>
        <label className="block">
          <span className="mb-1 block text-stone-500">Order no</span>
          <FilterClear
            goVisible={orderNoEntered}
            onGo={findByOrderNo}
            onClear={() => setDraft((current) => ({ ...current, orderNo: "" }))}
          >
            <input
              className={`w-full rounded border py-1 pl-2 ${orderNoEntered ? "pr-10" : "pr-6"}`}
              value={draft.orderNo}
              onChange={(e) => setDraft((current) => ({ ...current, orderNo: e.target.value }))}
            />
          </FilterClear>
        </label>
        <div>
          <span className="mb-1 block text-stone-500">Status</span>
          <FilterClear onClear={() => setDraft((current) => ({ ...current, status: "open" }))}>
            <div className="flex flex-wrap gap-x-3 gap-y-1 py-1 pr-6 text-sm">
              <label className="inline-flex items-center">
                <input
                  type="radio"
                  className="mr-1"
                  name="filter-shipment-status"
                  checked={draft.status === "open"}
                  onChange={() => setDraft((current) => ({ ...current, status: "open" }))}
                />
                Open
              </label>
              {SHIPMENT_STATUS.map((status) => (
                <label key={status} className="inline-flex items-center">
                  <input
                    type="radio"
                    className="mr-1"
                    name="filter-shipment-status"
                    checked={draft.status === status}
                    onChange={() => setDraft((current) => ({ ...current, status }))}
                  />
                  {shipmentStatusLabel(status)}
                </label>
              ))}
              <label className="inline-flex items-center">
                <input
                  type="radio"
                  className="mr-1"
                  name="filter-shipment-status"
                  checked={draft.status === "all"}
                  onChange={() => setDraft((current) => ({ ...current, status: "all" }))}
                />
                All
              </label>
            </div>
          </FilterClear>
        </div>
        <div>
          <span className="mb-1 block text-stone-500">Priority</span>
          <FilterClear onClear={() => setDraft((current) => ({ ...current, priorityId: "" }))}>
            <div className="flex flex-wrap gap-x-3 gap-y-1 py-1 pr-6 text-sm">
              {priorities.map((priority) => (
                <label key={priority.id} className="inline-flex items-center">
                  <input
                    type="radio"
                    className="mr-1"
                    name="filter-shipment-priority"
                    checked={draft.priorityId === priority.id}
                    onChange={() => setDraft((current) => ({ ...current, priorityId: priority.id }))}
                  />
                  {priority.name}
                </label>
              ))}
            </div>
          </FilterClear>
        </div>
        <label className="block">
          <span className="mb-1 block text-stone-500">Picker</span>
          <FilterClear onClear={() => setDraft((current) => ({ ...current, pickerId: "" }))}>
            <ComboBox
              allowEmpty
              placeholder="Picker"
              className={field}
              value={draft.pickerId}
              onChange={(id) => setDraft((current) => ({ ...current, pickerId: id }))}
              options={pickerOptions}
            />
          </FilterClear>
        </label>
        <div className="flex gap-2">
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-stone-500">Date from</span>
            <FilterClear onClear={() => setDraft((current) => ({ ...current, dateFrom: "" }))}>
              <input
                type="date"
                className={field}
                value={draft.dateFrom}
                onChange={(e) => setDraft((current) => ({ ...current, dateFrom: e.target.value }))}
              />
            </FilterClear>
          </label>
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-stone-500">Date to</span>
            <FilterClear onClear={() => setDraft((current) => ({ ...current, dateTo: "" }))}>
              <input
                type="date"
                className={field}
                value={draft.dateTo}
                onChange={(e) => setDraft((current) => ({ ...current, dateTo: e.target.value }))}
              />
            </FilterClear>
          </label>
        </div>
        <label className="block">
          <span className="mb-1 block text-stone-500">Tracking No</span>
          <FilterClear onClear={() => setDraft((current) => ({ ...current, trackingNo: "" }))}>
            <input
              className={field}
              value={draft.trackingNo}
              onChange={(e) => setDraft((current) => ({ ...current, trackingNo: e.target.value }))}
            />
          </FilterClear>
        </label>
      </DockedFilterPanel>
    </>
  );
}
