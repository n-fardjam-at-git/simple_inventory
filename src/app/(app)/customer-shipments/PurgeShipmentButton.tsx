"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DismissNote } from "@/components/DismissNote";
import { WorkingBeside } from "@/components/WorkingBeside";
import { purgeShipment } from "./actions";

/** Admin only. Deletes the shipment, then each order on it that is on no other shipment. */
export function PurgeShipmentButton({
  shipmentId,
  shipmentNo,
  afterHref,
}: {
  shipmentId: string;
  shipmentNo: number;
  /** After a purge on the shipment page, go back to the list. */
  afterHref?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();

  function purge() {
    if (busy) return;
    if (
      !confirm(
        `Purge shipment ${shipmentNo}? This deletes the shipment, and each order on it that is on no other shipment. Inventory stays as it is.`,
      )
    ) {
      return;
    }
    setError(null);
    setBusy(true);
    start(async () => {
      try {
        const message = await purgeShipment(shipmentId);
        if (message) setError(message);
        else if (afterHref) router.push(afterHref);
        else router.refresh();
      } finally {
        setBusy(false);
      }
    });
  }

  return (
    <div>
      <div className="inline-flex items-center gap-2 rounded-md border border-stone-300 bg-stone-50 px-2 py-1">
        <span className="relative">
          <button
            type="button"
            className="text-xs text-red-700 underline"
            onClick={purge}
          >
            Purge
          </button>
          {busy ? <WorkingBeside /> : null}
        </span>
      </div>
      {error ? (
        <DismissNote className="mt-2 text-xs text-red-700" onDismiss={() => setError(null)}>
          {error}
        </DismissNote>
      ) : null}
    </div>
  );
}
