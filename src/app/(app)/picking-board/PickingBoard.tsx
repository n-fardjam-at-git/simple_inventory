"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { ComboBox } from "@/components/ComboBox";
import { DismissNote } from "@/components/DismissNote";
import { Btn, Card } from "@/components/ui";
import { startPicking } from "./actions";
import { BoardToolbar } from "./BoardToolbar";
import { PriorityColumns, type BoardRow, type PriorityColumn } from "./PriorityColumns";

export type BoardPicker = { id: string; label: string };

/** The board, with Pick on the title while a pending shipment is selected. */
export function PickingBoard({
  columns,
  boxed,
  pickers,
  canPick,
}: {
  columns: PriorityColumn[];
  boxed: BoardRow[];
  pickers: BoardPicker[];
  canPick: boolean;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  function onSelect(rowId: string) {
    setSelected((current) => (current === rowId ? null : rowId));
    setAsking(false);
  }

  const row = [...columns.flatMap((column) => column.rows), ...boxed].find((item) => item.id === selected);
  const showPick = canPick && row?.statusKey === "pending";

  return (
    <div className="flex h-[calc(100dvh-3rem)] flex-col">
      <BoardToolbar onPick={showPick && row ? () => setAsking(true) : null} />
      <PriorityColumns columns={columns} boxed={boxed} selected={selected} onSelect={onSelect} />
      {asking && showPick && row ? (
        <PickCard
          row={row}
          pickers={pickers}
          onClose={() => setAsking(false)}
        />
      ) : null}
    </div>
  );
}

function PickCard({
  row,
  pickers,
  onClose,
}: {
  row: BoardRow;
  pickers: BoardPicker[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [pickerId, setPickerId] = useState(row.pickerId ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const options =
    !row.pickerId || pickers.some((person) => person.id === row.pickerId)
      ? pickers
      : [...pickers, { id: row.pickerId, label: row.picker === "—" ? "Staff" : row.picker }];

  function close() {
    if (!busy) onClose();
  }

  async function pick() {
    if (busy) return;
    setErr(null);
    setBusy(true);
    const message = await startPicking(row.id, pickerId);
    setBusy(false);
    if (message) {
      setErr(message);
      return;
    }
    router.refresh();
    onClose();
  }

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-transparent p-4" onClick={close}>
      <Card className="w-full max-w-sm shadow-lg" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="font-medium">Pick shipment {row.shipmentNo}?</p>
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
            value={pickerId}
            onChange={setPickerId}
            options={options}
          />
        </label>
        {err ? (
          <DismissNote className="mb-3 text-xs text-red-700" onDismiss={() => setErr(null)}>
            {err}
          </DismissNote>
        ) : null}
        <div className="flex items-center gap-2">
          <Btn type="button" busy={busy} onClick={() => void pick()}>
            Pick
          </Btn>
          <button
            type="button"
            className="rounded border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-800 hover:bg-stone-50"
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
