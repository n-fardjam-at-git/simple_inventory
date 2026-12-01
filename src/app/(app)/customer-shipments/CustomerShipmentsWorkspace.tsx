"use client";

import { useMemo, useState } from "react";
import { FitPage } from "@/components/list/FitList";
import { PageTitle } from "@/components/ui";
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

export function CustomerShipmentsWorkspace({
  rows,
  lines,
  focusId = null,
  canWrite,
  customers,
  priorities,
  pickers,
  orders,
  charges,
}: {
  rows: CustomerShipmentRow[];
  lines: ShipmentLine[];
  /** The shipment to select when the page opens (from the pick list). */
  focusId?: string | null;
  /** Admin and warehouse. A sales rep only reads. */
  canWrite: boolean;
  customers: ShipmentCustomer[];
  priorities: { id: string; name: string }[];
  pickers: ShipmentPicker[];
  orders: ShipmentOrderChoice[];
  charges: ShipmentChargeChoice[];
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [byPriority, setByPriority] = useState(false);
  const shipment = rows.find((row) => row.id === openId) ?? null;
  const shown = useMemo(() => {
    if (!byPriority) return rows;
    return [...rows].sort(
      (a, b) =>
        (a.priority_sort ?? 9999) - (b.priority_sort ?? 9999) || b.shipment_no - a.shipment_no,
    );
  }, [rows, byPriority]);

  return (
    <>
      <FitPage>
        <PageTitle
          title="Customer shipments"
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
                    title="Clear"
                    onClick={() => setByPriority(false)}
                  >
                    ×
                  </button>
                ) : null}
              </div>
            </div>
          }
        />
        {canWrite ? <NewShipmentForm customers={customers} /> : null}
        <CustomerShipmentsTable
          rows={shown}
          lines={lines}
          priorities={priorities}
          focusId={focusId}
          canWrite={canWrite}
          pickers={pickers}
          onOpen={setOpenId}
        />
      </FitPage>
      <ShipmentProductsPanel
        open={shipment != null}
        onClose={() => setOpenId(null)}
        shipment={shipment}
        lines={lines.filter((line) => line.customer_shipment_id === openId)}
        canWrite={canWrite}
        orders={orders}
        charges={charges}
      />
    </>
  );
}
