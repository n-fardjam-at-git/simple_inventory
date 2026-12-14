"use client";

import { createPortal } from "react-dom";
import { Card } from "@/components/ui";
import { PickListWorkspace } from "@/app/(app)/pick-list/PickListWorkspace";

/** The selected lines, on Customer orders. The Pick list page stays separate. */
export function StartPickingCard({
  userId,
  orderId,
  onClose,
}: {
  userId: string;
  orderId: string;
  onClose: () => void;
}) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-transparent p-4"
      onClick={onClose}
    >
      <Card
        className="flex h-[min(42rem,calc(100dvh-2rem))] w-[min(56rem,calc(100vw-2rem))] max-w-none flex-col shadow-lg"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
          <p className="font-medium">Start/manage picking</p>
          <button
            type="button"
            className="rounded border border-stone-300 px-2.5 py-1 text-lg leading-none text-stone-700 hover:bg-stone-100"
            aria-label="Close"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col">
          <PickListWorkspace userId={userId} surface="card" orderId={orderId} />
        </div>
      </Card>
    </div>,
    document.body,
  );
}
