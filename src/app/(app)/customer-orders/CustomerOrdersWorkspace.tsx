"use client";

import { useMemo, useState } from "react";
import { FitPage } from "@/components/list/FitList";
import { Btn, PageTitle } from "@/components/ui";
import { ComboBox } from "@/components/ComboBox";
import { NumericInput } from "@/components/NumericInput";
import { DockedFilterPanel, filterToggleClass } from "@/components/filter/DockedFilterPanel";
import { FilterClear } from "@/components/filter/FilterClear";
import { customerPickLabel } from "@/lib/customer";
import { SHIP_AT_ONCE } from "@/lib/customer-order";
import { PRODUCT_TYPE } from "@/lib/product-type";
import type { SeasonRow } from "@/lib/season";
import { addPicks, hasPick, isShippableOrder, removePick } from "@/lib/pick-list";
import { usePickList, writePickBack } from "@/components/pick/usePickList";
import { CustomerOrdersTable, type CustomerOrderRow, type OrderPickAll } from "./CustomerOrdersTable";
import { StartPickingCard } from "./StartPickingCard";
import { NewOrderForm } from "./NewOrderForm";
import {
  OrderProductsPanel,
  type CatalogChoice,
  type ChargeChoice,
  type OrderPick,
  type OrderProductLine,
  type SetItem,
} from "./OrderProductsPanel";

type Customer = {
  id: string;
  account_no: number;
  company_name: string;
  account_number: string | null;
  term: string | null;
};
type Address = {
  id: string;
  customer_id: string;
  address_type: string;
  location_name: string | null;
  city: string | null;
  address_line1: string | null;
};
type ShipmentMethod = { id: string; shipper: string | null; method: string };
type TransmissionMethod = { id: string; name: string };
type PaymentTerm = { term: string; days_due: number | null };

type Filters = {
  orderNo: string;
  customerId: string;
  season: string;
  openness: string;
  startFrom: string;
  startTo: string;
  leftToShip: string;
  productIds: string[];
};

const EMPTY: Filters = {
  orderNo: "",
  customerId: "",
  season: "",
  openness: "",
  startFrom: "",
  startTo: "",
  leftToShip: "",
  productIds: [],
};

function filtersActive(filters: Filters) {
  return Boolean(
    filters.orderNo.trim() ||
      filters.customerId ||
      filters.season ||
      filters.openness ||
      filters.startFrom ||
      filters.startTo ||
      filters.leftToShip.trim() ||
      filters.productIds.length,
  );
}

const OPEN_STATUS = new Set(["pending", "approved", "picking", "back_order", "short_shipped"]);

const field = "w-full rounded border py-1 pr-6 pl-2";

const SORT = {
  orderNo: "order-no",
  leftAsc: "left-asc",
  leftDesc: "left-desc",
} as const;

function sortRows(rows: CustomerOrderRow[], sort: string) {
  if (sort === SORT.leftAsc) {
    return [...rows].sort((a, b) => a.left_to_ship - b.left_to_ship || b.order_no - a.order_no);
  }
  if (sort === SORT.leftDesc) {
    return [...rows].sort((a, b) => b.left_to_ship - a.left_to_ship || b.order_no - a.order_no);
  }
  return rows;
}

function applyFilters(rows: CustomerOrderRow[], filters: Filters, lines: OrderProductLine[]) {
  const orderNo = filters.orderNo.trim().toLocaleLowerCase("en");
  const wanted = new Set(filters.productIds);
  const ordersWithProduct = wanted.size
    ? new Set(
        lines
          .filter((line) => wanted.has(line.product_id))
          .map((line) => line.customer_order_id),
      )
    : null;
  return rows.filter((row) => {
    if (orderNo && !String(row.order_no).toLocaleLowerCase("en").includes(orderNo)) return false;
    if (filters.customerId && row.customer_id !== filters.customerId) return false;
    if (filters.season && row.future_season !== filters.season) return false;
    if (filters.openness === "open" && !OPEN_STATUS.has(row.status)) return false;
    if (filters.openness === "complete" && row.status !== "complete") return false;
    if (filters.startFrom && (!row.start_date || row.start_date < filters.startFrom)) return false;
    if (filters.startTo && (!row.start_date || row.start_date > filters.startTo)) return false;
    if (filters.leftToShip.trim() && row.left_to_ship !== Number(filters.leftToShip)) return false;
    if (ordersWithProduct && !ordersWithProduct.has(row.id)) return false;
    return true;
  });
}

export function CustomerOrdersWorkspace({
  rows,
  userId,
  openOrderId,
  openProductId,
  mayApprove,
  canWrite,
  isAdmin,
  customers,
  addresses,
  shipmentMethods,
  transmissionMethods,
  seasons,
  terms,
  lines,
  setItems,
  catalog,
  charges,
}: {
  rows: CustomerOrderRow[];
  /** The login that owns the pick list kept in this browser. */
  userId: string;
  /** Back from the pick list: the order whose products open, and the product to select. */
  openOrderId: string | null;
  openProductId: string | null;
  /** Admin and warehouse. They also pick and ship. */
  mayApprove: boolean;
  /** Admin, warehouse with Sales at Edit, and the sales rep. View only reads. */
  canWrite: boolean;
  /** Only Admin can delete an order that has shipped quantity. */
  isAdmin: boolean;
  customers: Customer[];
  addresses: Address[];
  shipmentMethods: ShipmentMethod[];
  transmissionMethods: TransmissionMethod[];
  seasons: SeasonRow[];
  terms: PaymentTerm[];
  lines: OrderProductLine[];
  setItems: SetItem[];
  catalog: CatalogChoice[];
  charges: ChargeChoice[];
}) {
  const returnTo = rows.some((row) => row.id === openOrderId) ? openOrderId : null;
  const [openId, setOpenId] = useState<string | null>(returnTo);
  /** The product row to select in the products panel, until the panel closes. */
  const [focusProductId, setFocusProductId] = useState<string | null>(
    returnTo ? openProductId : null,
  );
  const [filterOpen, setFilterOpen] = useState(false);
  const [pickingOpen, setPickingOpen] = useState(false);
  const [pickingOrderId, setPickingOrderId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [applied, setApplied] = useState<Filters>(EMPTY);
  const [comboKey, setComboKey] = useState(0);
  const [focusId, setFocusId] = useState<string | null>(returnTo);
  const [focusNonce, setFocusNonce] = useState(returnTo ? 1 : 0);
  const pickList = usePickList(userId);
  const [sort, setSort] = useState<string>(SORT.orderNo);
  const [productPick, setProductPick] = useState("");
  const filtered = useMemo(
    () => sortRows(applyFilters(rows, applied, lines), sort),
    [rows, applied, lines, sort],
  );
  const isFiltered = filtersActive(applied);
  const orderNoEntered = Boolean(draft.orderNo.trim());
  const order = rows.find((row) => row.id === openId) ?? null;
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
          account_number: row.account === "—" ? null : row.account,
        }),
      });
    }
    return options.sort((a, b) => a.label.localeCompare(b.label, "en", { sensitivity: "base" }));
  }, [customers, rows]);

  /** Ship at once, then each season. Orders store the season name. */
  const seasonOptions = useMemo(() => {
    const names = new Set<string>([SHIP_AT_ONCE]);
    for (const season of seasons) names.add(season.season);
    for (const row of rows) if (row.future_season) names.add(row.future_season);
    return [...names].map((name) => ({ id: name, label: name }));
  }, [seasons, rows]);

  /** Active merchandise, plus a product that is on an order and no longer active. */
  const productOptions = useMemo(() => {
    const byId = new Map<string, string>();
    for (const product of catalog) byId.set(product.id, product.label);
    for (const line of lines) {
      if (line.type !== PRODUCT_TYPE.merchandise || byId.has(line.product_id)) continue;
      byId.set(line.product_id, line.label);
    }
    return [...byId.entries()]
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label, "en", { sensitivity: "base" }));
  }, [catalog, lines]);

  /** This order's picked products, while the order can ship and the login may ship. */
  const mayPick = mayApprove && pickList.ready;
  const pickedHere = new Set(
    order
      ? pickList.list
          .flatMap((customer) => customer.orders)
          .filter((item) => item.order_id === order.id)
          .flatMap((item) => item.products)
      : [],
  );
  const orderPick: OrderPick | null =
    mayPick && order && isShippableOrder(order.status)
      ? {
          picked: pickedHere,
          onToggle: (productId) => {
            if (pickedHere.has(productId)) {
              pickList.update((list) => removePick(list, order.id, productId));
              return;
            }
            pickList.update((list) => addPicks(list, order.customer_id, order.id, [productId]));
            writePickBack(userId, { order_id: order.id, product_id: productId });
          },
        }
      : null;
  const pickAll: OrderPickAll | null = mayPick
    ? {
        isPicked: (orderId, productId) => hasPick(pickList.list, orderId, productId),
        onPickAll: (row, productIds) => {
          pickList.update((list) => addPicks(list, row.customer_id, row.id, productIds));
          writePickBack(userId, { order_id: row.id, product_id: null });
        },
      }
    : null;

  function addProduct() {
    if (!productPick || draft.productIds.includes(productPick)) return;
    setDraft((current) => ({ ...current, productIds: [...current.productIds, productPick] }));
    setProductPick("");
  }

  function reset() {
    setDraft(EMPTY);
    setApplied(EMPTY);
    setProductPick("");
    setComboKey((key) => key + 1);
  }

  function findByOrderNo() {
    const text = draft.orderNo.trim().toLocaleLowerCase("en");
    if (!text) return;
    const row = filtered.find((item) => String(item.order_no).toLocaleLowerCase("en") === text);
    if (!row) return;
    setFocusId(row.id);
    setFocusNonce((nonce) => nonce + 1);
    setFilterOpen(false);
  }

  return (
    <>
      <FitPage>
        <PageTitle
          title="Customer orders"
          actions={
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm text-stone-600">Sort by left to ship</span>
                <div className="inline-flex overflow-hidden rounded border border-stone-300 bg-white">
                  <button
                    type="button"
                    className={`px-2.5 py-1.5 text-sm leading-none ${
                      sort === SORT.leftAsc
                        ? "bg-stone-900 text-white"
                        : "text-stone-800 hover:bg-stone-50"
                    }`}
                    aria-label="Sort by left to ship low to high"
                    title="Low to high"
                    onClick={() => setSort(SORT.leftAsc)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className={`border-l border-stone-300 px-2.5 py-1.5 text-sm leading-none ${
                      sort === SORT.leftDesc
                        ? "bg-stone-900 text-white"
                        : "text-stone-800 hover:bg-stone-50"
                    }`}
                    aria-label="Sort by left to ship high to low"
                    title="High to low"
                    onClick={() => setSort(SORT.leftDesc)}
                  >
                    ↓
                  </button>
                  {sort !== SORT.orderNo ? (
                    <button
                      type="button"
                      className="border-l border-stone-300 px-2.5 py-1.5 text-sm leading-none text-stone-800 hover:bg-stone-50"
                      aria-label="Clear sort"
                      title="Clear"
                      onClick={() => setSort(SORT.orderNo)}
                    >
                      ×
                    </button>
                  ) : null}
                </div>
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
        {canWrite ? (
        <NewOrderForm
          customers={customers}
          addresses={addresses}
          shipmentMethods={shipmentMethods}
          transmissionMethods={transmissionMethods}
          seasons={seasons}
          terms={terms}
        />
        ) : null}
        <CustomerOrdersTable
          rows={filtered}
          mayApprove={mayApprove}
          canWrite={canWrite}
          isAdmin={isAdmin}
          customers={customers}
          addresses={addresses}
          shipmentMethods={shipmentMethods}
          transmissionMethods={transmissionMethods}
          seasons={seasons}
          terms={terms}
          lines={lines}
          onOpen={setOpenId}
          pickAll={pickAll}
          onOpenPickList={
            mayPick
              ? (orderId) => {
                  setPickingOrderId(orderId);
                  setPickingOpen(true);
                }
              : null
          }
          focusId={focusId}
          focusNonce={focusNonce}
        />
      </FitPage>
      <OrderProductsPanel
        open={openId != null}
        onClose={() => {
          setOpenId(null);
          setFocusProductId(null);
        }}
        pick={orderPick}
        focusProductId={focusProductId}
        focusNonce={focusProductId ? 1 : 0}
        orderId={openId}
        orderNo={order?.order_no ?? null}
        customer={order?.customer ?? null}
        lines={lines.filter((line) => line.customer_order_id === openId)}
        setItems={setItems}
        catalog={catalog}
        charges={charges}
        readOnly={!canWrite || order?.status === "canceled"}
      />
      {pickingOpen && pickingOrderId ? (
        <StartPickingCard
          userId={userId}
          orderId={pickingOrderId}
          onClose={() => setPickingOpen(false)}
        />
      ) : null}
      <DockedFilterPanel
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        onApply={() => setApplied(draft)}
        onReset={reset}
        comboKey={comboKey}
      >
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
          <span className="mb-1 block text-stone-500">Season</span>
          <FilterClear onClear={() => setDraft((current) => ({ ...current, season: "" }))}>
            <ComboBox
              allowEmpty
              placeholder="Season"
              className={field}
              value={draft.season}
              onChange={(id) => setDraft((current) => ({ ...current, season: id }))}
              options={seasonOptions}
            />
          </FilterClear>
        </label>
        <label className="block">
          <span className="mb-1 block text-stone-500">Open or complete</span>
          <FilterClear onClear={() => setDraft((current) => ({ ...current, openness: "" }))}>
            <ComboBox
              allowEmpty
              placeholder="Open or complete"
              className={field}
              value={draft.openness}
              onChange={(id) => setDraft((current) => ({ ...current, openness: id }))}
              options={[
                { id: "open", label: "Open" },
                { id: "complete", label: "Complete" },
              ]}
            />
          </FilterClear>
        </label>
        <div className="flex gap-2">
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-stone-500">Start from</span>
            <FilterClear onClear={() => setDraft((current) => ({ ...current, startFrom: "" }))}>
              <input
                type="date"
                className={field}
                value={draft.startFrom}
                onChange={(e) => setDraft((current) => ({ ...current, startFrom: e.target.value }))}
              />
            </FilterClear>
          </label>
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-stone-500">Start to</span>
            <FilterClear onClear={() => setDraft((current) => ({ ...current, startTo: "" }))}>
              <input
                type="date"
                className={field}
                value={draft.startTo}
                onChange={(e) => setDraft((current) => ({ ...current, startTo: e.target.value }))}
              />
            </FilterClear>
          </label>
        </div>
        <label className="block">
          <span className="mb-1 block text-stone-500">Left to ship</span>
          <FilterClear onClear={() => setDraft((current) => ({ ...current, leftToShip: "" }))}>
            <NumericInput
              aria-label="Left to ship"
              className={field}
              value={draft.leftToShip}
              onChange={(e) => setDraft((current) => ({ ...current, leftToShip: e.target.value }))}
            />
          </FilterClear>
        </label>
        <div>
          <span className="mb-1 block text-stone-500">Products</span>
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <ComboBox
                allowEmpty
                placeholder="Product"
                className={field}
                value={productPick}
                onChange={setProductPick}
                options={productOptions.filter((product) => !draft.productIds.includes(product.id))}
              />
            </div>
            <Btn type="button" onClick={addProduct}>
              Add
            </Btn>
          </div>
          {draft.productIds.length ? (
            <ul className="mt-2 overflow-hidden rounded-lg border border-slate-200 bg-white">
              {draft.productIds.map((id) => {
                const label = productOptions.find((product) => product.id === id)?.label ?? "Product";
                return (
                  <li
                    key={id}
                    className="flex items-center justify-between gap-2 border-b border-slate-200 px-2 py-1 text-sm last:border-b-0"
                  >
                    <span className="min-w-0 truncate">{label}</span>
                    <button
                      type="button"
                      className="shrink-0 px-1 text-base leading-none text-stone-500 hover:text-stone-800"
                      aria-label={`Remove ${label}`}
                      onClick={() =>
                        setDraft((current) => ({
                          ...current,
                          productIds: current.productIds.filter((productId) => productId !== id),
                        }))
                      }
                    >
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      </DockedFilterPanel>
    </>
  );
}
