"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ComboBox } from "@/components/ComboBox";
import { DismissNote } from "@/components/DismissNote";
import { EmptyDetails } from "@/components/list/EmptyDetails";
import { FitList } from "@/components/list/FitList";
import { RowButtons, SelectableRow, useList } from "@/components/list/ListTable";
import { Btn, Card } from "@/components/ui";
import { SysFolder, SysFolderOpen } from "@/components/icons/SysImages";
import {
  isOpenShipment,
  passedPicking,
  SHIPMENT_OPEN_STATUS,
  SHIPMENT_STATUS,
  shipmentStatusLabel,
} from "@/lib/customer-shipment";
import { hasTitle } from "@/lib/staff-name";
import { summarizeOrder } from "@/lib/order-summary";
import { FieldClear } from "../customer-orders/NewOrderForm";
import { WorkingBeside } from "@/components/WorkingBeside";
import { PurgeShipmentButton } from "./PurgeShipmentButton";
import {
  advanceShipmentStatus,
  deleteShipment,
  saveAccountingShipment,
  saveShipmentHeader,
  shipShipmentOn,
} from "./actions";
import { shipmentSummaryLine, type ShipmentLine } from "./ShipmentProductsPanel";

export type CustomerShipmentRow = {
  id: string;
  shipment_no: number;
  created_date: string | null;
  date_shipped: string | null;
  customer_id: string;
  customer: string;
  account_no: number | null;
  account: string | null;
  status: string;
  /** Order numbers on this shipment, low to high. */
  orders: number[];
  priority_id: string | null;
  priority: string | null;
  /** Lower ships first. A blank priority sorts last. */
  priority_sort: number | null;
  /** Soonest Deliver by on the orders of this shipment. */
  deliver_by: string | null;
  terms: string | null;
  shipment_method_id: string | null;
  shipping_method: string | null;
  sales_rep_id: string | null;
  sales_rep: string | null;
  picker_id: string | null;
  picker: string | null;
  created_by: string | null;
  updated_by: string | null;
  tracking_no: string | null;
  /** The invoice number in Sage. */
  sage_invoice_no: string | null;
  notes: string | null;
  ship_to: string[];
  bill_to: string[];
};

export type ShipmentPicker = { id: string; label: string; title?: string | null };
export type ShipmentMethodChoice = { id: string; label: string; active: boolean };
export type ShipmentRepChoice = { id: string; label: string };

function todayIso() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function CustomerShipmentsTable({
  rows,
  lines,
  focusId = null,
  focusNonce = 0,
  canWrite,
  canShip,
  canPurge = false,
  basePath = "/customer-shipments",
  accounting = false,
  priorities,
  pickers,
  terms = [],
  methods = [],
  salesReps = [],
  onOpen,
}: {
  rows: CustomerShipmentRow[];
  lines: ShipmentLine[];
  focusId?: string | null;
  focusNonce?: number;
  /** Admin and warehouse. A sales rep only reads. */
  canWrite: boolean;
  /** Admin, or warehouse with Shipping at Edit and the Accounting title. */
  canShip: boolean;
  canPurge?: boolean;
  basePath?: string;
  accounting?: boolean;
  priorities: { id: string; name: string }[];
  pickers: ShipmentPicker[];
  terms?: string[];
  methods?: ShipmentMethodChoice[];
  salesReps?: ShipmentRepChoice[];
  onOpen: (id: string) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [shipping, setShipping] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteErr, setDeleteErr] = useState<string | null>(null);
  const router = useRouter();
  const onSelect = useCallback((id: string | null) => {
    setSelectedId(id);
    setEditing(false);
    setShipping(false);
    setDeleteErr(null);
  }, []);
  const selected = rows.find((row) => row.id === selectedId) ?? null;

  async function remove() {
    if (!selected || deleting) return;
    if (!confirm(`Delete shipment ${selected.shipment_no}?`)) return;
    setDeleteErr(null);
    setDeleting(true);
    try {
      const message = await deleteShipment(selected.id);
      if (message) setDeleteErr(message);
      else router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 gap-3">
      <div className="flex min-h-0 w-1/2 min-w-0 flex-col">
        <FitList
          items={rows}
          getKey={(row) => row.id}
          stretch
          focusId={focusId}
          focusNonce={focusNonce}
          thead={
            <thead>
              <SelectionBridge onSelect={onSelect} />
              <tr className="text-stone-500">
                <th className="py-1">Shipment</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Orders</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Shipped</th>
              </tr>
            </thead>
          }
          renderRow={(row) => <ShipmentRow row={row} basePath={basePath} />}
        />
      </div>
      <ShipmentDetailsPanel
        shipment={selected}
        lines={selected ? lines.filter((line) => line.customer_shipment_id === selected.id) : []}
        canWrite={canWrite}
        canShip={canShip}
        canPurge={canPurge}
        accounting={accounting}
        pickers={pickers}
        deleting={deleting}
        deleteError={deleteErr}
        onDismissDeleteError={() => setDeleteErr(null)}
        onDelete={() => void remove()}
        onOpen={() => {
          if (selected) onOpen(selected.id);
        }}
        onEdit={() => {
          if (selected) setEditing(true);
        }}
        onShip={() => {
          if (selected) setShipping(true);
        }}
      />
      {editing && selected && canWrite && selected.status !== "canceled" ? (
        <ShipmentEditCard
          key={selected.id}
          shipment={selected}
          priorities={priorities}
          pickers={pickers}
          onClose={() => setEditing(false)}
        />
      ) : null}
      {editing && selected && accounting && canShip && selected.status !== "canceled" ? (
        <AccountingEditCard
          key={selected.id}
          shipment={selected}
          terms={terms}
          methods={methods}
          salesReps={salesReps}
          onClose={() => setEditing(false)}
        />
      ) : null}
      {shipping && selected && accounting && canShip && selected.status === "boxed_ready" ? (
        <ShipCard key={selected.id} shipment={selected} onClose={() => setShipping(false)} />
      ) : null}
    </div>
  );
}

function SelectionBridge({ onSelect }: { onSelect: (id: string | null) => void }) {
  const { selectedId } = useList();
  useEffect(() => {
    onSelect(selectedId);
  }, [onSelect, selectedId]);
  return null;
}

function ShipmentRow({ row, basePath }: { row: CustomerShipmentRow; basePath: string }) {
  return (
    <SelectableRow id={row.id}>
      <td className="tabular-nums">
        <Link href={`${basePath}/${row.id}`} className="underline">
          {row.shipment_no}
        </Link>
      </td>
      <td className="tabular-nums">{row.created_date ?? "—"}</td>
      <td>{row.customer}</td>
      <td className="tabular-nums">{row.orders.length ? row.orders.join(", ") : "—"}</td>
      <td>{row.priority || "—"}</td>
      <td>{shipmentStatusLabel(row.status)}</td>
      <td className="tabular-nums">{row.date_shipped ?? "—"}</td>
    </SelectableRow>
  );
}

function ShipmentDetailsPanel({
  shipment,
  lines,
  canWrite,
  canShip,
  canPurge,
  accounting,
  pickers,
  deleting,
  deleteError,
  onDismissDeleteError,
  onDelete,
  onOpen,
  onEdit,
  onShip,
}: {
  shipment: CustomerShipmentRow | null;
  lines: ShipmentLine[];
  canWrite: boolean;
  canShip: boolean;
  canPurge: boolean;
  accounting: boolean;
  pickers: ShipmentPicker[];
  deleting: boolean;
  deleteError: string | null;
  onDismissDeleteError: () => void;
  onDelete: () => void;
  onOpen: () => void;
  onEdit: () => void;
  onShip: () => void;
}) {
  const canceled = shipment?.status === "canceled";
  const shipped = shipment?.status === "shipped";

  return (
    <div className="flex min-h-0 w-1/2 min-w-0 flex-col overflow-hidden rounded-lg border border-stone-300 bg-white p-3">
      {shipment ? (
        <>
          <div className="flex min-h-[39px] shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-stone-300 pb-1">
            <h2 className="min-w-0 truncate text-sm leading-5">
              <span className="font-medium text-stone-900">{shipment.customer}</span>
              <span className="font-normal text-stone-500"> · Shipment No {shipment.shipment_no}</span>
            </h2>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                className="group inline-flex h-[34px] cursor-pointer rounded text-stone-600 hover:text-stone-900 [&_svg]:h-[34px] [&_svg]:w-[34px]"
                aria-label="Open shipment"
                title="Open shipment"
                onClick={onOpen}
              >
                <SysFolder className="block group-hover:hidden" />
                <SysFolderOpen className="hidden group-hover:block" />
              </button>
              <div className="inline-flex h-[34px] items-stretch overflow-hidden rounded-[10px] border border-[#F5A024] bg-white">
                <span className="flex items-center bg-[#F5A024] px-3 text-sm font-semibold tracking-wide text-white">
                  REPORTS
                </span>
                {(
                  [
                    [`/customer-shipments/${shipment.id}/print`, "Pick list", "Pick list for this shipment"],
                    [`/customer-shipments/${shipment.id}/boxes/print`, "Box list", "Blank box list for the packers"],
                    [`/customer-shipments/${shipment.id}/packing/print`, "Packing list", "Packing list for this shipment"],
                    [`/customer-shipments/${shipment.id}/invoice/print`, "Invoice", "Invoice for this shipment"],
                  ] as const
                )
                  .filter(([, label]) => {
                    if (accounting) return label !== "Pick list" && label !== "Box list";
                    if (label === "Invoice") return false;
                    if (label === "Packing list") return passedPicking(shipment.status);
                    return true;
                  })
                  .map(([href, label, title]) => (
                    <Link
                      key={label}
                      href={href}
                      target="_blank"
                      rel="noreferrer"
                      title={title}
                      className="flex items-center border-l border-[#F5A024]/40 px-2.5 text-xs text-stone-800 hover:bg-orange-50"
                    >
                      {label}
                    </Link>
                  ))}
              </div>
              {accounting && canShip && !canceled ? (
                <>
                  <span className="mx-0.5 h-6 w-px shrink-0 bg-stone-300" aria-hidden />
                  <div className="[&>div]:flex-nowrap">
                    <RowButtons
                      editing={false}
                      dirty={false}
                      onEdit={onEdit}
                      onSave={() => {}}
                      onCancel={() => {}}
                    />
                  </div>
                </>
              ) : null}
              {canPurge && shipment ? (
                <>
                  <span className="mx-0.5 h-6 w-px shrink-0 bg-stone-300" aria-hidden />
                  <PurgeShipmentButton shipmentId={shipment.id} shipmentNo={shipment.shipment_no} />
                </>
              ) : null}
              {canWrite ? (
                <>
                  <span className="mx-0.5 h-6 w-px shrink-0 bg-stone-300" aria-hidden />
                  {canceled ? (
                    // A canceled shipment cannot be edited, so the chip holds Delete only.
                    <div className="inline-flex items-center gap-2 rounded-md border border-stone-300 bg-stone-50 px-2 py-1">
                      <span className="relative">
                        <button
                          type="button"
                          className="text-xs text-red-700 underline"
                          onClick={onDelete}
                        >
                          Delete
                        </button>
                        {deleting ? <WorkingBeside /> : null}
                      </span>
                    </div>
                  ) : (
                    <div className="[&>div]:flex-nowrap">
                      <RowButtons
                        editing={false}
                        dirty={false}
                        deleting={deleting}
                        onEdit={onEdit}
                        onSave={() => {}}
                        onCancel={() => {}}
                        onDelete={shipped ? undefined : onDelete}
                      />
                    </div>
                  )}
                </>
              ) : null}
            </div>
          </div>
          {deleteError ? (
            <DismissNote className="mt-3 text-xs text-red-700" onDismiss={onDismissDeleteError}>
              {deleteError}
            </DismissNote>
          ) : null}
          <ShipmentStatusRadios
            status={shipment.status}
            shipmentId={shipment.id}
            canWrite={canWrite}
            canShip={canShip}
            accounting={accounting}
            pickers={pickers}
            pickerId={shipment.picker_id}
            onShip={onShip}
          />
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto pt-3 [&>*]:shrink-0">
            <Section cols={accounting ? 4 : 3}>
              <Fact label="Picker" value={shipment.picker || "—"} />
              <Fact label="Tracking No" value={shipment.tracking_no || "—"} />
              {accounting ? (
                <Fact label="Sage invoice No" value={shipment.sage_invoice_no || "—"} />
              ) : null}
              <Fact label="Last updated by" value={shipment.updated_by || "—"} />
            </Section>
            <Section title="Customer" cols={4}>
              <Fact
                label="Account"
                value={shipment.account_no == null ? "—" : String(shipment.account_no)}
              />
              <Fact label="Sage" value={shipment.account || "—"} />
              <Fact label="Sales rep" value={shipment.sales_rep || "—"} />
              <Fact label="Entered by" value={shipment.created_by || "—"} />
            </Section>
            <Section title="Terms and shipping" cols={2}>
              <Fact label="Terms" value={shipment.terms || "—"} />
              <Fact label="Shipping method" value={shipment.shipping_method || "—"} />
              <Fact label="Priority" value={shipment.priority || "—"} />
              <Fact label="Deliver by" value={shipment.deliver_by || "—"} />
            </Section>
            <div className="grid grid-cols-2 gap-2">
              <Address title="Ship to" lines={shipment.ship_to} />
              <Address title="Bill to" lines={shipment.bill_to} />
            </div>
            <Section title="Notes" fill>
              <p className="whitespace-pre-wrap text-[13px] text-stone-900">{shipment.notes || "—"}</p>
            </Section>
          </div>
          <ShipmentSummaryGroup lines={lines} onOpen={onOpen} />
        </>
      ) : (
        <EmptyDetails src="/landing/shipping.jpg" label="Select a shipment." />
      )}
    </div>
  );
}

const CARD_CLOSE =
  "rounded border border-stone-300 px-2.5 py-1 text-lg leading-none text-stone-700 hover:bg-stone-100";
const CARD_CANCEL =
  "rounded border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-800 hover:bg-stone-50";
const FIELD = "w-full rounded border py-1 pr-6 pl-2";

/** Ship is one step and is not undone, so it asks first. */
function ShipCard({ shipment, onClose }: { shipment: CustomerShipmentRow; onClose: () => void }) {
  const router = useRouter();
  const [date, setDate] = useState(todayIso);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function close() {
    if (!busy) onClose();
  }

  async function ship() {
    if (busy) return;
    if (!date) {
      setErr("Enter the date shipped.");
      return;
    }
    setErr(null);
    setBusy(true);
    try {
      const message = await shipShipmentOn(shipment.id, date);
      if (message) {
        setErr(message);
        return;
      }
      router.refresh();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-transparent p-4"
      onClick={close}
    >
      <Card className="w-full max-w-sm shadow-lg" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="font-medium">Ship shipment {shipment.shipment_no}?</p>
          <button type="button" className={CARD_CLOSE} aria-label="Close" onClick={close}>
            ×
          </button>
        </div>
        <div className="space-y-3 text-sm">
          <p className="text-stone-600">Stock comes off inventory and the shipment is locked.</p>
          <label className="block">
            <span className="mb-1 block text-xs text-stone-500">Date shipped</span>
            <input
              type="date"
              aria-label="Date shipped"
              className="rounded border px-2 py-1"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          {err ? <DismissNote onDismiss={() => setErr(null)}>{err}</DismissNote> : null}
          <div className="flex items-center gap-2">
            <Btn type="button" busy={busy} onClick={() => void ship()}>
              Ship
            </Btn>
            <button type="button" className={CARD_CANCEL} onClick={close}>
              Cancel
            </button>
          </div>
        </div>
      </Card>
    </div>,
    document.body,
  );
}

/**
 * Accounting: terms, shipping method, and sales rep while the shipment is open;
 * tracking number and Sage invoice number until it is canceled.
 */
export function AccountingEditCard({
  shipment,
  terms,
  methods,
  salesReps,
  onClose,
}: {
  shipment: CustomerShipmentRow;
  terms: string[];
  methods: ShipmentMethodChoice[];
  salesReps: ShipmentRepChoice[];
  onClose: () => void;
}) {
  const router = useRouter();
  const open = isOpenShipment(shipment.status);
  const initial = {
    terms: shipment.terms ?? "",
    methodId: shipment.shipment_method_id ?? "",
    salesRepId: shipment.sales_rep_id ?? "",
    trackingNo: shipment.tracking_no ?? "",
    sageInvoiceNo: shipment.sage_invoice_no ?? "",
  };
  const [term, setTerm] = useState(initial.terms);
  const [methodId, setMethodId] = useState(initial.methodId);
  const [salesRepId, setSalesRepId] = useState(initial.salesRepId);
  const [trackingNo, setTrackingNo] = useState(initial.trackingNo);
  const [sageInvoiceNo, setSageInvoiceNo] = useState(initial.sageInvoiceNo);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const dirty =
    trackingNo !== initial.trackingNo ||
    sageInvoiceNo !== initial.sageInvoiceNo ||
    (open &&
      (term !== initial.terms || methodId !== initial.methodId || salesRepId !== initial.salesRepId));
  const methodOptions = methods
    .filter((method) => method.active || method.id === initial.methodId)
    .map((method) => ({ id: method.id, label: method.label }));
  const termOptions = [...new Set([initial.terms, ...terms].filter(Boolean))].map((value) => ({
    id: value,
    label: value,
  }));
  const repOptions =
    !initial.salesRepId || salesReps.some((person) => person.id === initial.salesRepId)
      ? salesReps
      : [...salesReps, { id: initial.salesRepId, label: shipment.sales_rep || "Sales rep" }];

  function close() {
    if (!saving) onClose();
  }

  async function save() {
    if (saving) return;
    const formData = new FormData();
    formData.set("tracking_no", trackingNo);
    formData.set("sage_invoice_no", sageInvoiceNo);
    if (open) {
      formData.set("terms", term);
      formData.set("shipment_method_id", methodId);
      formData.set("sales_rep_id", salesRepId);
    }
    setErr(null);
    setSaving(true);
    try {
      const message = await saveAccountingShipment(shipment.id, formData);
      if (message) {
        setErr(message);
        return;
      }
      router.refresh();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-transparent p-4"
      onClick={close}
    >
      <Card
        className="max-h-[90vh] w-full max-w-md overflow-auto shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="min-w-0 font-medium">Shipment No {shipment.shipment_no}</p>
          <button type="button" className={CARD_CLOSE} aria-label="Close" onClick={close}>
            ×
          </button>
        </div>
        <div className="space-y-3 text-sm">
          {open ? (
            <>
              <label className="block">
                <span className="mb-1 block text-xs text-stone-500">Terms</span>
                <FieldClear onClear={() => setTerm("")}>
                  <ComboBox
                    allowEmpty
                    placeholder="Terms"
                    aria-label="Terms"
                    className={FIELD}
                    value={term}
                    onChange={setTerm}
                    options={termOptions}
                  />
                </FieldClear>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs text-stone-500">Shipping method</span>
                <ComboBox
                  placeholder="Shipping method"
                  aria-label="Shipping method"
                  className={FIELD}
                  value={methodId}
                  onChange={setMethodId}
                  options={methodOptions}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs text-stone-500">Sales rep</span>
                <FieldClear onClear={() => setSalesRepId("")}>
                  <ComboBox
                    allowEmpty
                    placeholder="Sales rep"
                    aria-label="Sales rep"
                    className={FIELD}
                    value={salesRepId}
                    onChange={setSalesRepId}
                    options={repOptions}
                  />
                </FieldClear>
              </label>
            </>
          ) : null}
          <label className="block">
            <span className="mb-1 block text-xs text-stone-500">Tracking No</span>
            <FieldClear onClear={() => setTrackingNo("")}>
              <input
                aria-label="Tracking No"
                className={FIELD}
                value={trackingNo}
                onChange={(e) => setTrackingNo(e.target.value)}
              />
            </FieldClear>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-stone-500">Sage invoice No</span>
            <FieldClear onClear={() => setSageInvoiceNo("")}>
              <input
                aria-label="Sage invoice No"
                className={FIELD}
                value={sageInvoiceNo}
                onChange={(e) => setSageInvoiceNo(e.target.value)}
              />
            </FieldClear>
          </label>
          {err ? <DismissNote onDismiss={() => setErr(null)}>{err}</DismissNote> : null}
          {dirty || saving ? (
            <div className="flex items-center gap-2">
              <Btn type="button" busy={saving} onClick={() => void save()}>
                Save
              </Btn>
              <button type="button" className={CARD_CANCEL} onClick={close}>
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

/**
 * Status and picker while the shipment is open; tracking number and notes
 * until it is canceled.
 * A shipped shipment keeps its status and picker.
 */
function ShipmentEditCard({
  shipment,
  priorities,
  pickers,
  onClose,
}: {
  shipment: CustomerShipmentRow;
  priorities: { id: string; name: string }[];
  pickers: ShipmentPicker[];
  onClose: () => void;
}) {
  const router = useRouter();
  const open = isOpenShipment(shipment.status);
  const initial = {
    status: shipment.status,
    priorityId: shipment.priority_id ?? "",
    pickerId: shipment.picker_id ?? "",
    trackingNo: shipment.tracking_no ?? "",
    notes: shipment.notes ?? "",
  };
  const [status, setStatus] = useState(initial.status);
  const [priorityId, setPriorityId] = useState(initial.priorityId);
  const [pickerId, setPickerId] = useState(initial.pickerId);
  const [trackingNo, setTrackingNo] = useState(initial.trackingNo);
  const [notes, setNotes] = useState(initial.notes);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const dirty =
    trackingNo !== initial.trackingNo ||
    notes !== initial.notes ||
    (open &&
      (status !== initial.status || priorityId !== initial.priorityId || pickerId !== initial.pickerId));
  /** A picker who is no longer admin or warehouse stays on the list for this shipment. */
  const pickerOptions =
    !initial.pickerId || pickers.some((person) => person.id === initial.pickerId)
      ? pickers
      : [...pickers, { id: initial.pickerId, label: shipment.picker || "Staff" }];

  function close() {
    if (!saving) onClose();
  }

  async function save() {
    if (saving) return;
    if (open && status === "canceled" && !confirm("Cancel this shipment? It cannot be reopened.")) {
      return;
    }
    const formData = new FormData();
    formData.set("status", status);
    if (open) formData.set("priority_id", priorityId);
    formData.set("picker_id", pickerId);
    formData.set("tracking_no", trackingNo);
    formData.set("notes", notes);
    setErr(null);
    setSaving(true);
    try {
      const message = await saveShipmentHeader(shipment.id, formData);
      if (message) {
        setErr(message);
        return;
      }
      router.refresh();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-transparent p-4"
      onClick={close}
    >
      <Card
        className="max-h-[90vh] w-full max-w-md overflow-auto shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="min-w-0 font-medium">Shipment No {shipment.shipment_no}</p>
          <button type="button" className={CARD_CLOSE} aria-label="Close" onClick={close}>
            ×
          </button>
        </div>
        <div className="space-y-3 text-sm">
          {open ? (
            <>
              <label className="block">
                <span className="mb-1 block text-xs text-stone-500">Status</span>
                <select
                  aria-label="Status"
                  className="w-full rounded border px-2 py-1"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  {SHIPMENT_OPEN_STATUS.map((value) => (
                    <option key={value} value={value}>
                      {shipmentStatusLabel(value)}
                    </option>
                  ))}
                  <option value="canceled">{shipmentStatusLabel("canceled")}</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs text-stone-500">Priority</span>
                <ComboBox
                  placeholder="Priority"
                  aria-label="Priority"
                  className={FIELD}
                  value={priorityId}
                  onChange={setPriorityId}
                  options={priorities.map((priority) => ({ id: priority.id, label: priority.name }))}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs text-stone-500">Picker</span>
                <FieldClear onClear={() => setPickerId("")}>
                  <ComboBox
                    allowEmpty
                    placeholder="Picker"
                    aria-label="Picker"
                    className={FIELD}
                    value={pickerId}
                    onChange={setPickerId}
                    options={pickerOptions}
                  />
                </FieldClear>
              </label>
            </>
          ) : null}
          <label className="block">
            <span className="mb-1 block text-xs text-stone-500">Tracking No</span>
            <FieldClear onClear={() => setTrackingNo("")}>
              <input
                aria-label="Tracking No"
                className={FIELD}
                value={trackingNo}
                onChange={(e) => setTrackingNo(e.target.value)}
              />
            </FieldClear>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-stone-500">Notes</span>
            <FieldClear top onClear={() => setNotes("")}>
              <textarea
                aria-label="Notes"
                rows={3}
                className={`${FIELD} min-h-16`}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </FieldClear>
          </label>
          {err ? <DismissNote onDismiss={() => setErr(null)}>{err}</DismissNote> : null}
          {dirty || saving ? (
            <div className="flex items-center gap-2">
              <Btn type="button" busy={saving} onClick={() => void save()}>
                Save
              </Btn>
              <button type="button" className={CARD_CANCEL} onClick={close}>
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

const GROUP = "overflow-hidden rounded-md border border-stone-300 bg-stone-50";
const GROUP_BODY = "px-3 py-2";

const SHIPMENT_STAGE_LINES: (typeof SHIPMENT_STATUS)[number][][] = [
  ["pending", "picking", "picked", "boxed_ready"],
  ["shipped", "canceled"],
];

function StartPickingCard({
  shipmentId,
  pickerId,
  pickers,
  onClose,
}: {
  shipmentId: string;
  pickerId: string | null;
  pickers: ShipmentPicker[];
  onClose: () => void;
}) {
  const router = useRouter();
  const options = pickers.filter((person) => hasTitle(person.title, "Picker"));
  const [picked, setPicked] = useState(
    pickerId && options.some((person) => person.id === pickerId) ? pickerId : "",
  );
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function close() {
    if (!busy) onClose();
  }

  async function start() {
    if (busy) return;
    setErr(null);
    setBusy(true);
    try {
      const message = await advanceShipmentStatus(shipmentId, picked);
      if (message) {
        setErr(message);
        return;
      }
      router.refresh();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-transparent p-4" onClick={close}>
      <Card className="w-full max-w-sm shadow-lg" onClick={(event) => event.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="font-medium">Start Picking</p>
          <button
            type="button"
            className="rounded border border-stone-300 px-2.5 py-1 text-lg leading-none text-stone-700 hover:bg-stone-100"
            aria-label="Close"
            onClick={close}
          >
            ×
          </button>
        </div>
        <label className="mb-3 block text-sm">
          <span className="mb-1 block text-xs text-stone-500">Picker</span>
          <ComboBox
            allowEmpty
            placeholder="Picker"
            aria-label="Picker"
            className="w-full rounded border py-1 pl-2"
            value={picked}
            onChange={setPicked}
            options={options}
          />
        </label>
        {err ? (
          <DismissNote className="mb-3 text-xs text-red-700" onDismiss={() => setErr(null)}>
            {err}
          </DismissNote>
        ) : null}
        <div className="flex items-center gap-2">
          <Btn type="button" busy={busy} onClick={() => void start()}>
            Start Picking
          </Btn>
          <button
            type="button"
            className="rounded border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-800 hover:bg-stone-50"
            disabled={busy}
            onClick={close}
          >
            Cancel
          </button>
        </div>
      </Card>
    </div>,
    document.body,
  );
}

const NEXT_STAGE: Record<string, { label: string; status?: string; ship?: boolean; picker?: boolean }> = {
  pending: { label: "Start Picking", status: "picking", picker: true },
  picking: { label: "Picked", status: "picked" },
  picked: { label: "Boxed & Ready", status: "boxed_ready" },
  boxed_ready: { label: "Ship", ship: true },
};

/** Header status as one radio per stage. The arrow moves an open shipment one step forward. */
function ShipmentStatusRadios({
  status,
  shipmentId,
  canWrite,
  canShip,
  accounting,
  pickers,
  pickerId,
  onShip,
}: {
  status: string;
  shipmentId: string;
  canWrite: boolean;
  canShip: boolean;
  accounting: boolean;
  pickers: ShipmentPicker[];
  pickerId: string | null;
  onShip: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const step = NEXT_STAGE[status];

  useEffect(() => {
    setErr(null);
    setPicking(false);
  }, [shipmentId, status]);

  async function advance() {
    if (!step || busy) return;
    if (step.ship) {
      onShip();
      return;
    }
    if (step.picker) {
      setPicking(true);
      return;
    }
    setErr(null);
    setBusy(true);
    try {
      const message = await advanceShipmentStatus(shipmentId);
      if (message) setErr(message);
      else router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`${GROUP} mt-2 text-xs`} role="radiogroup" aria-label="Shipment stage" aria-readonly="true">
      <div className="flex items-center gap-2 border-b border-stone-300 bg-stone-200 px-3 py-1">
        <h3 className="text-xs font-semibold text-stone-800">Shipment stage</h3>
        {!accounting && canWrite && step && !step.ship ? (
          <span className="relative inline-flex items-center">
            <button
              type="button"
              className="h-7 bg-[#F5A024] pr-5 pl-3 text-xs font-semibold whitespace-nowrap text-white disabled:opacity-40"
              style={{ clipPath: "polygon(0 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 0 100%)" }}
              disabled={busy}
              title={`Set the status to ${shipmentStatusLabel(step.status)}`}
              onClick={() => void advance()}
            >
              {step.label}
            </button>
            {busy ? <WorkingBeside side="right" /> : null}
          </span>
        ) : null}
      </div>
      {err ? (
        <DismissNote className="px-3 pt-2 text-xs text-red-700" onDismiss={() => setErr(null)}>
          {err}
        </DismissNote>
      ) : null}
      {picking ? (
        <StartPickingCard
          shipmentId={shipmentId}
          pickerId={pickerId}
          pickers={pickers}
          onClose={() => setPicking(false)}
        />
      ) : null}
      <div className={`${GROUP_BODY} space-y-1`}>
        {SHIPMENT_STAGE_LINES.map((line, lineIndex) => {
          const radios = line.map((item, itemIndex) => {
            const on = item === status;
            const color =
              item === "pending" ? "text-red-700" : item === "picking" ? "text-yellow-600" : "text-stone-800";
            const radio = (
              <label
                key={item}
                className={`pointer-events-none inline-flex items-center gap-1 ${color} ${on ? "font-semibold" : "font-normal"}`}
              >
                {lineIndex === 0 ? <span className="tabular-nums">{itemIndex + 1}</span> : null}
                <input
                  type="radio"
                  name={`shipment-status-${shipmentId}`}
                  checked={on}
                  tabIndex={-1}
                  onChange={() => {}}
                />
                {shipmentStatusLabel(item)}
              </label>
            );
            if (accounting && item === "boxed_ready" && canShip && status === "boxed_ready") {
              return (
                <span key={item} className="inline-flex items-center gap-2">
                  {radio}
                  <button
                    type="button"
                    className="relative h-7 overflow-hidden rounded-lg border border-[#FDE68A]/60 bg-[linear-gradient(135deg,#F59E0B,#D97706)] px-2.5 text-xs font-semibold text-white shadow-[0_1px_2px_rgba(217,119,6,0.28)]"
                    onClick={onShip}
                  >
                    <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/30 to-transparent" />
                    <span className="relative">Ship</span>
                  </button>
                </span>
              );
            }
            return radio;
          });
          if (lineIndex === 1) {
            return (
              <div key={line[0]} className="flex items-center gap-2">
                <span className="tabular-nums text-stone-800">5</span>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-stone-300 bg-white px-2 py-1">
                  {radios}
                </div>
              </div>
            );
          }
          return (
            <div key={line[0]} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {radios}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Highlighted block header across the top of a group. */
function GroupHeader({ children }: { children: ReactNode }) {
  return (
    <h3 className="border-b border-stone-300 bg-stone-200 px-3 py-1 text-xs font-semibold text-stone-800">
      {children}
    </h3>
  );
}

const FACT_COLS = {
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-4",
} as const;

/** One bordered group. With `cols` the children are Facts in a compact grid. */
function Section({
  title,
  cols,
  fill = false,
  children,
}: {
  title?: string;
  cols?: keyof typeof FACT_COLS;
  /** Grow to take the free height under the other groups. */
  fill?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={fill ? `${GROUP} flex min-h-20 flex-1 flex-col !shrink` : GROUP}>
      {title ? <GroupHeader>{title}</GroupHeader> : null}
      <div className={fill ? `${GROUP_BODY} min-h-0 flex-1` : GROUP_BODY}>
        {cols ? (
          <dl className={`grid ${FACT_COLS[cols]} gap-x-3 gap-y-1.5`}>{children}</dl>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] leading-tight text-stone-500">{label}</dt>
      <dd className="text-[13px] leading-tight break-words text-stone-900">{value}</dd>
    </div>
  );
}

function Address({ title, lines }: { title: string; lines: string[] }) {
  return (
    <section className={GROUP}>
      <GroupHeader>{title}</GroupHeader>
      <div className={GROUP_BODY}>
        {lines.length ? (
          lines.map((line, i) => (
            <p key={i} className="text-[13px] leading-tight text-stone-900">
              {line}
            </p>
          ))
        ) : (
          <p className="text-[13px] text-stone-400">—</p>
        )}
      </div>
    </section>
  );
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/**
 * Shipment summary, pinned under the scrolling details: one row per item, total quantity,
 * surcharges, freight, grand total. These are the quantities on this shipment.
 */
function ShipmentSummaryGroup({ lines, onOpen }: { lines: ShipmentLine[]; onOpen: () => void }) {
  const totals = summarizeOrder(lines.map(shipmentSummaryLine));
  const row = "border-b border-stone-200";
  return (
    <section
      className={`${GROUP} mt-2 shrink-0 cursor-pointer hover:border-stone-400`}
      title="Open the shipment products"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
    >
      <GroupHeader>Shipment summary</GroupHeader>
      <div className={GROUP_BODY}>
        <table className="w-full text-[13px] leading-tight">
          <tbody>
            {totals.items.map((item) => (
              <tr key={item.item} className={row}>
                <td className="w-10 py-0.5 text-right tabular-nums">{item.units}</td>
                <td className="py-0.5 pl-2">{item.item}</td>
                <td className="py-0.5 text-right tabular-nums">{usd.format(item.amount)}</td>
              </tr>
            ))}
            <tr className={`${row} font-semibold`}>
              <td className="w-10 py-0.5 text-right tabular-nums">{totals.units}</td>
              <td className="py-0.5 pl-2">Total quantity</td>
              <td className="py-0.5 text-right tabular-nums">{usd.format(totals.merchandise)}</td>
            </tr>
            <tr className={row}>
              <td />
              <td className="py-0.5 pl-2">Surcharges</td>
              <td className="py-0.5 text-right tabular-nums">{usd.format(totals.surcharge)}</td>
            </tr>
            <tr className={row}>
              <td />
              <td className="py-0.5 pl-2">Freight</td>
              <td className="py-0.5 text-right tabular-nums">{usd.format(totals.freight)}</td>
            </tr>
            <tr>
              <td />
              <th className="py-1 pl-2 text-left text-sm font-semibold">Grand total</th>
              <td className="py-1 text-right text-sm font-semibold tabular-nums">
                {usd.format(totals.total)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
