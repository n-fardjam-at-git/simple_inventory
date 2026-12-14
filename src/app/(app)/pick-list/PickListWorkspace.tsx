"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ComboBox } from "@/components/ComboBox";
import { DismissNote } from "@/components/DismissNote";
import { EmptyDetails } from "@/components/list/EmptyDetails";
import { FitList, FitPage } from "@/components/list/FitList";
import { SelectableRow, useList } from "@/components/list/ListTable";
import { readPickBack, usePickList } from "@/components/pick/usePickList";
import { Btn, Card, PageTitle } from "@/components/ui";
import { orderStatusLabel } from "@/lib/customer-order";
import { shipmentStatusLabel } from "@/lib/customer-shipment";
import {
  isShippableOrder,
  pickedOrderIds,
  removeOrders,
  removePick,
  type PickBack,
  type PickList,
} from "@/lib/pick-list";
import { PRODUCT_TYPE } from "@/lib/product-type";
import {
  addPicksToShipment,
  createShipmentFromPicks,
  loadOpenShipments,
  loadPickOrders,
  loadShipmentPriorities,
  type OpenShipmentChoice,
  type ShipmentPriorityChoice,
  type PickData,
  type PickLineInfo,
  type PickOrderInfo,
} from "./actions";

type BranchProduct = { line: PickLineInfo; problem: string | null };
type BranchOrder = { order: PickOrderInfo; problem: string | null; products: BranchProduct[] };

/** One customer and one set of main properties. A branch becomes one shipment. */
type Branch = {
  key: string;
  customer_id: string;
  customer: string;
  /** The first order, for the ship-to, bill-to, terms, shipping method, and sales rep. */
  head: PickOrderInfo;
  orders: BranchOrder[];
};

type LineItem =
  | { kind: "order"; id: string; entry: BranchOrder }
  | { kind: "product"; id: string; order: PickOrderInfo; product: BranchProduct };

const BUTTON =
  "rounded border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-800 hover:bg-stone-50";

/** The shop cart buttons: amber gradient, gold edge, gloss. */
const CART_BUTTON =
  "relative h-9 overflow-hidden rounded-lg border border-[#FDE68A]/60 bg-[linear-gradient(135deg,#F59E0B,#D97706)] px-4 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(217,119,6,0.28)] disabled:opacity-40";

/** Why a picked line can no longer ship, or null. */
function lineProblem(line: PickLineInfo) {
  if (line.status !== "pending" && line.status !== "back_order") {
    return `Line is ${orderStatusLabel(line.status).toLowerCase()}`;
  }
  // On a shipment that has not shipped. It cannot go on a second one.
  if (line.picking) return "Already on a shipment";
  if (line.left_to_ship <= 0) {
    return line.type === PRODUCT_TYPE.merchandise ? "Nothing left to ship" : "Already on a shipment";
  }
  return null;
}

function buildBranches(list: PickList, data: PickData): Branch[] {
  const orderById = new Map(data.orders.map((order) => [order.id, order]));
  const lineByKey = new Map(data.lines.map((line) => [`${line.order_id}:${line.product_id}`, line]));
  const byKey = new Map<string, Branch>();
  for (const customer of list) {
    for (const picked of customer.orders) {
      const order = orderById.get(picked.order_id);
      if (!order) continue;
      const products = picked.products
        .flatMap((productId) => {
          const line = lineByKey.get(`${order.id}:${productId}`);
          return line ? [{ line, problem: lineProblem(line) }] : [];
        })
        .sort(
          (a, b) =>
            a.line.type - b.line.type ||
            a.line.label.localeCompare(b.line.label, "en", { sensitivity: "base" }),
        );
      if (!products.length) continue;
      const key = `${order.customer_id}|${order.ship_key}`;
      const branch = byKey.get(key) ?? {
        key,
        customer_id: order.customer_id,
        customer: order.customer,
        head: order,
        orders: [],
      };
      branch.orders.push({
        order,
        problem: isShippableOrder(order.status)
          ? null
          : `Order is ${orderStatusLabel(order.status).toLowerCase()}`,
        products,
      });
      byKey.set(key, branch);
    }
  }
  const branches = [...byKey.values()];
  for (const branch of branches) {
    branch.orders.sort((a, b) => a.order.order_no - b.order.order_no);
    branch.head = branch.orders[0].order;
  }
  return branches.sort(
    (a, b) =>
      a.customer.localeCompare(b.customer, "en", { sensitivity: "base" }) ||
      a.head.ship_to.join(" ").localeCompare(b.head.ship_to.join(" "), "en", { sensitivity: "base" }),
  );
}

function branchProductCount(branch: Branch) {
  return branch.orders.reduce((sum, entry) => sum + entry.products.length, 0);
}

function branchHasProblem(branch: Branch) {
  return branch.orders.some(
    (entry) => entry.problem || entry.products.some((product) => product.problem),
  );
}

/** A product already on some shipment can still be added to that shipment. Anything else blocks. */
function branchBlocksAdd(branch: Branch) {
  return branch.orders.some(
    (entry) =>
      entry.problem ||
      entry.products.some(
        (product) => product.problem != null && product.problem !== "Already on a shipment",
      ),
  );
}

function branchPicks(branch: Branch) {
  return branch.orders.flatMap((entry) =>
    entry.products.map((product) => ({
      order_id: entry.order.id,
      product_id: product.line.product_id,
    })),
  );
}

function backHref(back: PickBack | null) {
  if (!back) return "/customer-orders";
  const product = back.product_id ? `&product=${encodeURIComponent(back.product_id)}` : "";
  return `/customer-orders?order=${encodeURIComponent(back.order_id)}${product}`;
}

export function PickListWorkspace({
  userId,
  surface = "page",
  orderId = null,
}: {
  userId: string;
  /** The Shipping page, or the Start/manage picking card on Customer orders. */
  surface?: "page" | "card";
  /** On the card, only this order's selected lines. The page keeps every order. */
  orderId?: string | null;
}) {
  const { list, ready, update } = usePickList(userId);
  const [data, setData] = useState<(PickData & { forIds: string }) | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [branchKey, setBranchKey] = useState<string | null>(null);
  const [lineBack, setLineBack] = useState<PickBack | null>(null);
  const [lastBack, setLastBack] = useState<PickBack | null>(null);
  const [creating, setCreating] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [created, setCreated] = useState<{ id: string; shipment_no: number; added?: boolean } | null>(
    null,
  );
  /** On the card, Add to an existing picking shows only when a matching open shipment exists. */
  const [canAdd, setCanAdd] = useState(false);

  const idsKey = useMemo(() => [...new Set(pickedOrderIds(list))].sort().join(","), [list]);

  useEffect(() => {
    setLastBack(readPickBack(userId));
  }, [userId]);

  // The pick list keeps ids only. The orders and what is left to ship are read as they are now.
  useEffect(() => {
    if (!ready) return;
    if (!idsKey) {
      setData({ orders: [], lines: [], forIds: "" });
      setLoadErr(null);
      return;
    }
    let alive = true;
    void loadPickOrders(idsKey.split(",")).then((result) => {
      if (!alive) return;
      if ("error" in result) {
        setLoadErr(result.error);
        return;
      }
      setLoadErr(null);
      setData({ ...result, forIds: idsKey });
    });
    return () => {
      alive = false;
    };
  }, [ready, idsKey, reload]);

  // An order that was deleted, or a product taken off its order, leaves the pick list.
  useEffect(() => {
    if (!data || data.forIds !== idsKey || !idsKey) return;
    const orders = new Set(data.orders.map((order) => order.id));
    const lines = new Set(data.lines.map((line) => `${line.order_id}:${line.product_id}`));
    const gone = list.some((customer) =>
      customer.orders.some(
        (order) =>
          !orders.has(order.order_id) ||
          order.products.some((productId) => !lines.has(`${order.order_id}:${productId}`)),
      ),
    );
    if (!gone) return;
    update((current) =>
      current
        .map((customer) => ({
          customer_id: customer.customer_id,
          orders: customer.orders
            .filter((order) => orders.has(order.order_id))
            .map((order) => ({
              order_id: order.order_id,
              products: order.products.filter((productId) =>
                lines.has(`${order.order_id}:${productId}`),
              ),
            }))
            .filter((order) => order.products.length > 0),
        }))
        .filter((customer) => customer.orders.length > 0),
    );
  }, [data, idsKey, list, update]);

  const branches = useMemo(() => {
    const all = data ? buildBranches(list, data) : [];
    if (!orderId) return all;
    return all.flatMap((item) => {
      const orders = item.orders.filter((entry) => entry.order.id === orderId);
      if (!orders.length) return [];
      return [{ ...item, head: orders[0].order, orders }];
    });
  }, [list, data, orderId]);
  const branch = branches.find((item) => item.key === branchKey) ?? null;

  useEffect(() => {
    if (!orderId) return;
    setBranchKey(branches[0]?.key ?? null);
  }, [orderId, branches]);

  const addCustomerId = surface === "card" ? branch?.customer_id ?? null : null;
  const addShipKey = surface === "card" ? branch?.head.ship_key ?? null : null;
  useEffect(() => {
    if (!addCustomerId || !addShipKey) {
      setCanAdd(false);
      return;
    }
    let alive = true;
    setCanAdd(false);
    void loadOpenShipments(addCustomerId).then((result) => {
      if (!alive) return;
      setCanAdd("error" in result ? false : result.some((shipment) => shipment.ship_key === addShipKey));
    });
    return () => {
      alive = false;
    };
  }, [addCustomerId, addShipKey]);

  const onBranchSelect = useCallback((key: string | null) => {
    setBranchKey(key);
    setLineBack(null);
    setErr(null);
    setAddOpen(false);
    setCreateOpen(false);
  }, []);

  function openCreate() {
    if (!branch || creating || adding) return;
    if (branchHasProblem(branch)) {
      setErr("Take the red lines off first.");
      return;
    }
    setErr(null);
    setCreateOpen(true);
  }

  async function createShipment(priorityId: string) {
    if (!branch || creating || adding) return null;
    setErr(null);
    setCreated(null);
    setCreating(true);
    try {
      const result = await createShipmentFromPicks(branch.customer_id, branchPicks(branch), priorityId);
      if ("error" in result) {
        // Something changed since the list was read. Read it again so the line shows red.
        setReload((n) => n + 1);
        return result.error;
      }
      setCreated(result);
      update((current) =>
        removeOrders(
          current,
          branch.orders.map((entry) => entry.order.id),
        ),
      );
      setCreateOpen(false);
      return null;
    } finally {
      setCreating(false);
    }
  }

  function openAdd() {
    if (!branch || creating || adding) return;
    if (branchBlocksAdd(branch)) {
      setErr("Take the red lines off first.");
      return;
    }
    setErr(null);
    setAddOpen(true);
  }

  async function addToShipment(shipmentId: string, priorityId: string) {
    if (!branch || creating || adding) return null;
    setErr(null);
    setCreated(null);
    setAdding(true);
    try {
      const result = await addPicksToShipment(shipmentId, branchPicks(branch), priorityId);
      if ("error" in result) {
        setReload((n) => n + 1);
        return result.error;
      }
      setCreated({ id: result.id, shipment_no: result.shipment_no, added: true });
      update((current) =>
        result.added.reduce(
          (list, pick) => removePick(list, pick.order_id, pick.product_id),
          current,
        ),
      );
      setAddOpen(false);
      return null;
    } finally {
      setAdding(false);
    }
  }

  function removeBranch() {
    if (!branch) return;
    if (!confirm(`Remove ${branch.customer || "this customer"} from the pick list?`)) return;
    update((current) =>
      removeOrders(
        current,
        branch.orders.map((entry) => entry.order.id),
      ),
    );
  }

  function clear() {
    if (orderId) {
      if (!confirm("Take this order off the pick list?")) return;
      setCreated(null);
      setErr(null);
      update((current) => removeOrders(current, [orderId]));
      return;
    }
    if (!confirm("Clear the pick list?")) return;
    setCreated(null);
    setErr(null);
    update(() => []);
  }

  const loading = !ready || data === null || data.forIds !== idsKey;

  const body = (
    <>
      {surface === "page" ? (
      <PageTitle
        title="Pick list"
        actions={
          <div className="flex items-center gap-2">
            <Link
              href={backHref(lineBack ?? lastBack)}
              className={BUTTON}
              title="Back to the product in Customer orders"
            >
              Back
            </Link>
            {list.length ? (
              <button type="button" className={BUTTON} onClick={clear}>
                Clear
              </button>
            ) : null}
          </div>
        }
      />
      ) : (orderId
          ? list.some((customer) =>
              customer.orders.some((item) => item.order_id === orderId && item.products.length > 0),
            )
          : list.length > 0) ? (
        <div className="flex shrink-0 justify-end">
          <button type="button" className={BUTTON} onClick={clear}>
            Clear
          </button>
        </div>
      ) : null}
      {loadErr ? (
        <DismissNote className="shrink-0 text-xs text-red-700" onDismiss={() => setLoadErr(null)}>
          {loadErr}
        </DismissNote>
      ) : null}
      {created ? (
        <p className="shrink-0 text-sm text-stone-700">
          {created.added
            ? `Added to Shipment No ${created.shipment_no}. `
            : `Shipment No ${created.shipment_no} was created. `}
          <Link className="underline" href={`/customer-shipments?shipment=${created.id}`}>
            Open the shipment
          </Link>
        </p>
      ) : null}
      <div className="flex min-h-0 flex-1 gap-3">
        {surface === "card" ? null : (
        <div className="flex min-h-0 w-1/2 min-w-0 flex-col">
          <FitList
            items={branches}
            getKey={(item) => item.key}
            stretch
            thead={
              <thead>
                <SelectionBridge onSelect={onBranchSelect} />
                <tr className="text-stone-500">
                  <th className="py-1">Customer</th>
                  <th>Ship to</th>
                  <th>Orders</th>
                  <th>Products</th>
                </tr>
              </thead>
            }
            renderRow={(item) => <BranchRow branch={item} />}
          />
        </div>
        )}
        <div
          className={`flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-stone-300 bg-white p-3 ${
            surface === "card" ? "w-full" : "w-1/2"
          }`}
        >
          {branch ? (
            <>
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-stone-300 pb-2">
                <h2 className="min-w-0 truncate text-sm leading-5">
                  <span className="font-medium text-stone-900">{branch.customer}</span>
                  <span className="font-normal text-stone-500">
                    {" "}
                    · {branchProductCount(branch)}{" "}
                    {branchProductCount(branch) === 1 ? "product" : "products"}
                  </span>
                </h2>
                <div className="flex shrink-0 items-center gap-2">
                  {surface === "card" && !canAdd ? null : (
                  <button
                    type="button"
                    className={CART_BUTTON}
                    disabled={creating || adding}
                    onClick={openAdd}
                  >
                    <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/30 to-transparent" />
                    <span className="relative">
                      {surface === "card" ? "Add to an existing picking" : "Add to shipment"}
                    </span>
                  </button>
                  )}
                  <span className="relative inline-flex">
                    <button
                      type="button"
                      className={CART_BUTTON}
                      disabled={creating || adding}
                      onClick={openCreate}
                    >
                    <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/30 to-transparent" />
                    <span className="relative">
                      {surface === "card" ? "Start picking" : "Create shipment"}
                    </span>
                    </button>
                  </span>
                  <span className="mx-0.5 h-6 w-px shrink-0 bg-stone-300" aria-hidden />
                  <div className="inline-flex items-center gap-2 rounded-md border border-stone-300 bg-stone-50 px-2 py-1">
                    <button
                      type="button"
                      className="text-xs text-red-700 underline"
                      onClick={removeBranch}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </div>
              {err ? (
                <DismissNote className="mt-3 text-xs text-red-700" onDismiss={() => setErr(null)}>
                  {err}
                </DismissNote>
              ) : null}
              <div className="flex shrink-0 flex-col gap-2 pt-3">
                <section className={GROUP}>
                  <dl className={`${GROUP_BODY} grid grid-cols-3 gap-x-3 gap-y-1.5`}>
                    <Fact label="Terms" value={branch.head.terms || "—"} />
                    <Fact label="Shipping method" value={branch.head.shipping_method || "—"} />
                    <Fact label="Sales rep" value={branch.head.sales_rep || "—"} />
                  </dl>
                </section>
                <div className="grid grid-cols-2 gap-2">
                  <Address title="Ship to" lines={branch.head.ship_to} />
                  <Address title="Bill to" lines={branch.head.bill_to} />
                </div>
              </div>
              <div className="mt-2 flex min-h-0 flex-1 flex-col">
                <BranchLines
                  key={branch.key}
                  branch={branch}
                  onSelect={setLineBack}
                  onRemoveOrder={(orderId) => update((current) => removeOrders(current, [orderId]))}
                  onRemoveProduct={(orderId, productId) =>
                    update((current) => removePick(current, orderId, productId))
                  }
                />
              </div>
            </>
          ) : surface === "card" || loading || list.length === 0 ? (
            <p className="m-auto text-sm text-stone-500">
              {loading
                ? "Loading…"
                : surface === "card"
                  ? "This order has no selected lines."
                  : "The pick list is empty."}
            </p>
          ) : (
            <EmptyDetails src="/landing/shipping.jpg" label="Select a customer." />
          )}
        </div>
      </div>
      {addOpen && branch ? (
        <AddToShipmentCard
          key={branch.key}
          title={surface === "card" ? "Add to an existing picking" : "Add to shipment"}
          empty={
            surface === "card"
              ? "No open picking matches this order."
              : "No open shipment matches this pick list."
          }
          customerId={branch.customer_id}
          shipKey={branch.head.ship_key}
          busy={adding}
          onAdd={addToShipment}
          onClose={() => {
            if (!adding) setAddOpen(false);
          }}
        />
      ) : null}
      {createOpen && branch ? (
        <CreateShipmentCard
          key={branch.key}
          title={surface === "card" ? "Start picking" : "Create shipment"}
          action={surface === "card" ? "Start" : "Create"}
          defaultPriorityId={branch.head.priority_id}
          busy={creating}
          onCreate={createShipment}
          onClose={() => {
            if (!creating) setCreateOpen(false);
          }}
        />
      ) : null}
    </>
  );
  return surface === "card" ? (
    <div className="flex min-h-0 flex-1 flex-col gap-3">{body}</div>
  ) : (
    <FitPage>{body}</FitPage>
  );
}

function normalPriority(priorities: ShipmentPriorityChoice[]) {
  return priorities.find((priority) => priority.name === "Normal")?.id ?? priorities[0]?.id ?? "";
}

function PriorityField({
  priorities,
  value,
  onChange,
}: {
  priorities: ShipmentPriorityChoice[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <label className="mt-3 block text-sm">
      <span className="mb-1 block text-xs text-stone-500">Priority</span>
      <ComboBox
        placeholder="Priority"
        aria-label="Priority"
        className="w-full rounded border bg-white py-1 pr-6 pl-2"
        value={value}
        onChange={onChange}
        options={priorities.map((priority) => ({ id: priority.id, label: priority.name }))}
      />
    </label>
  );
}

/** The method's priority, already selected, so it can be accepted or changed. */
function CreateShipmentCard({
  title,
  action,
  defaultPriorityId,
  busy,
  onCreate,
  onClose,
}: {
  title: string;
  action: string;
  defaultPriorityId: string | null;
  busy: boolean;
  onCreate: (priorityId: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [priorities, setPriorities] = useState<ShipmentPriorityChoice[] | null>(null);
  const [priorityId, setPriorityId] = useState(defaultPriorityId ?? "");
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void loadShipmentPriorities().then((result) => {
      if (!alive) return;
      if ("error" in result) {
        setLoadErr(result.error);
        setPriorities([]);
        return;
      }
      setPriorities(result);
      setPriorityId((current) => current || normalPriority(result));
    });
    return () => {
      alive = false;
    };
  }, []);

  async function create() {
    if (!priorityId || busy) return;
    setErr(null);
    const message = await onCreate(priorityId);
    if (message) setErr(message);
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-transparent p-4"
      onClick={onClose}
    >
      <Card className="w-full max-w-sm shadow-lg" onClick={(event) => event.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="font-medium">{title}</p>
          <button
            type="button"
            className="rounded border border-stone-300 px-2.5 py-1 text-lg leading-none text-stone-700 hover:bg-stone-100"
            aria-label="Close"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        {priorities == null ? (
          <p className="text-sm text-stone-500">Loading…</p>
        ) : loadErr ? (
          <DismissNote className="text-xs text-red-700" onDismiss={() => setLoadErr(null)}>
            {loadErr}
          </DismissNote>
        ) : (
          <PriorityField priorities={priorities} value={priorityId} onChange={setPriorityId} />
        )}
        {err ? (
          <DismissNote className="mt-3 text-xs text-red-700" onDismiss={() => setErr(null)}>
            {err}
          </DismissNote>
        ) : null}
        {priorityId ? (
          <div className="mt-4 flex items-center gap-2">
            <Btn type="button" busy={busy} onClick={() => void create()}>
              {action}
            </Btn>
            <button type="button" className={BUTTON} disabled={busy} onClick={onClose}>
              Cancel
            </button>
          </div>
        ) : null}
      </Card>
    </div>,
    document.body,
  );
}

/** Open shipments of this customer whose addresses, terms, shipping method, and sales rep match. */
function AddToShipmentCard({
  title,
  empty,
  customerId,
  shipKey,
  busy,
  onAdd,
  onClose,
}: {
  title: string;
  empty: string;
  customerId: string;
  shipKey: string;
  busy: boolean;
  onAdd: (shipmentId: string, priorityId: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [choices, setChoices] = useState<OpenShipmentChoice[] | null>(null);
  const [priorities, setPriorities] = useState<ShipmentPriorityChoice[] | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [shipmentId, setShipmentId] = useState("");
  const [priorityId, setPriorityId] = useState("");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void Promise.all([loadOpenShipments(customerId), loadShipmentPriorities()]).then(
      ([shipments, ranks]) => {
        if (!alive) return;
        if ("error" in shipments) {
          setLoadErr(shipments.error);
          setChoices([]);
        } else {
          setChoices(shipments.filter((shipment) => shipment.ship_key === shipKey));
        }
        if ("error" in ranks) {
          setLoadErr(ranks.error);
          setPriorities([]);
        } else {
          setPriorities(ranks);
        }
      },
    );
    return () => {
      alive = false;
    };
  }, [customerId, shipKey]);

  function chooseShipment(id: string) {
    setShipmentId(id);
    const shipment = (choices ?? []).find((row) => row.id === id);
    setPriorityId(shipment?.priority_id || normalPriority(priorities ?? []));
  }

  async function add() {
    if (!shipmentId || !priorityId || busy) return;
    setErr(null);
    const message = await onAdd(shipmentId, priorityId);
    if (message) setErr(message);
  }

  if (typeof document === "undefined") return null;
  const options = (choices ?? []).map((shipment) => ({
    id: shipment.id,
    label: `Shipment No ${shipment.shipment_no} · ${shipmentStatusLabel(shipment.status)}`,
  }));

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-transparent p-4"
      onClick={onClose}
    >
      <Card className="w-full max-w-sm shadow-lg" onClick={(event) => event.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="font-medium">{title}</p>
          <button
            type="button"
            className="rounded border border-stone-300 px-2.5 py-1 text-lg leading-none text-stone-700 hover:bg-stone-100"
            aria-label="Close"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        {choices == null ? (
          <p className="text-sm text-stone-500">Loading…</p>
        ) : loadErr ? (
          <DismissNote className="text-xs text-red-700" onDismiss={() => setLoadErr(null)}>
            {loadErr}
          </DismissNote>
        ) : options.length === 0 ? (
          <p className="text-sm text-stone-600">{empty}</p>
        ) : (
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-stone-500">Shipment</span>
            <ComboBox
              allowEmpty
              placeholder="Shipment"
              aria-label="Shipment"
              className="w-full rounded border bg-white py-1 pr-6 pl-2"
              value={shipmentId}
              onChange={chooseShipment}
              options={options}
            />
          </label>
        )}
        {shipmentId && priorities?.length ? (
          <PriorityField priorities={priorities} value={priorityId} onChange={setPriorityId} />
        ) : null}
        {err ? (
          <DismissNote className="mt-3 text-xs text-red-700" onDismiss={() => setErr(null)}>
            {err}
          </DismissNote>
        ) : null}
        {shipmentId && priorityId ? (
          <div className="mt-4 flex items-center gap-2">
            <Btn type="button" busy={busy} onClick={() => void add()}>
              Add
            </Btn>
            <button type="button" className={BUTTON} disabled={busy} onClick={onClose}>
              Cancel
            </button>
          </div>
        ) : null}
      </Card>
    </div>,
    document.body,
  );
}

function SelectionBridge({ onSelect }: { onSelect: (id: string | null) => void }) {
  const { selectedId } = useList();
  useEffect(() => {
    onSelect(selectedId);
  }, [onSelect, selectedId]);
  return null;
}

function BranchRow({ branch }: { branch: Branch }) {
  const bad = branchHasProblem(branch);
  return (
    <SelectableRow id={branch.key}>
      <td>{branch.customer}</td>
      <td>{branch.head.ship_to.slice(0, 1).join("") || "—"}</td>
      <td className="tabular-nums">{branch.orders.map((entry) => entry.order.order_no).join(", ")}</td>
      <td className={`tabular-nums ${bad ? "text-red-700" : ""}`}>{branchProductCount(branch)}</td>
    </SelectableRow>
  );
}

/** The selected customer's picked orders, each followed by its picked products. */
function BranchLines({
  branch,
  onSelect,
  onRemoveOrder,
  onRemoveProduct,
}: {
  branch: Branch;
  /** The selected order or product, for Back. */
  onSelect: (back: PickBack | null) => void;
  onRemoveOrder: (orderId: string) => void;
  onRemoveProduct: (orderId: string, productId: string) => void;
}) {
  const items: LineItem[] = branch.orders.flatMap((entry) => [
    { kind: "order" as const, id: `o:${entry.order.id}`, entry },
    ...entry.products.map((product) => ({
      kind: "product" as const,
      id: `p:${entry.order.id}:${product.line.product_id}`,
      order: entry.order,
      product,
    })),
  ]);
  const onLineSelect = useCallback(
    (id: string | null) => {
      const [kind, orderId, productId] = (id ?? "").split(":");
      if (!orderId) onSelect(null);
      else onSelect({ order_id: orderId, product_id: kind === "p" ? (productId ?? null) : null });
    },
    [onSelect],
  );

  return (
    <FitList
      items={items}
      getKey={(item) => item.id}
      stretch
      thead={
        <thead>
          <SelectionBridge onSelect={onLineSelect} />
          <tr className="text-stone-500">
            <th className="py-1">Order and product</th>
            <th className="w-24">Left to ship</th>
            <th></th>
            <th className="w-8"></th>
          </tr>
        </thead>
      }
      renderRow={(item) =>
        item.kind === "order" ? (
          <SelectableRow id={item.id}>
            <td className="font-medium">
              Order No {item.entry.order.order_no}
              {item.entry.order.po_no ? (
                <span className="font-normal text-stone-500"> · PO {item.entry.order.po_no}</span>
              ) : null}
            </td>
            <td className="font-medium tabular-nums">
              {item.entry.products
                .filter((product) => product.line.type === PRODUCT_TYPE.merchandise)
                .reduce((sum, product) => sum + product.line.left_to_ship, 0)}
            </td>
            <td className="text-xs text-red-700">{item.entry.problem ?? ""}</td>
            <td className="text-right">
              <RemoveButton
                label={`Take order ${item.entry.order.order_no} off the pick list`}
                onClick={() => onRemoveOrder(item.entry.order.id)}
              />
            </td>
          </SelectableRow>
        ) : (
          <SelectableRow id={item.id}>
            <td>
              <div className="pl-5">{item.product.line.label}</div>
            </td>
            <td className="tabular-nums">
              {item.product.line.type === PRODUCT_TYPE.merchandise
                ? item.product.line.left_to_ship
                : "—"}
            </td>
            <td className="text-xs text-red-700">{item.product.problem ?? ""}</td>
            <td className="text-right">
              <RemoveButton
                label={`Take ${item.product.line.label} off the pick list`}
                onClick={() => onRemoveProduct(item.order.id, item.product.line.product_id)}
              />
            </td>
          </SelectableRow>
        )
      }
    />
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="px-1 text-base leading-none text-stone-500 hover:text-stone-800"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      ×
    </button>
  );
}

const GROUP = "overflow-hidden rounded-md border border-stone-300 bg-stone-50";
const GROUP_BODY = "px-3 py-2";

/** Highlighted block header across the top of a group. */
function GroupHeader({ children }: { children: ReactNode }) {
  return (
    <h3 className="border-b border-stone-300 bg-stone-200 px-3 py-1 text-xs font-semibold text-stone-800">
      {children}
    </h3>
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
