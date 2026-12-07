"use client";

import type { ReactNode } from "react";

export type BoardRow = {
  id: string;
  shipmentNo: number;
  customer: string;
  picker: string;
  pickerId: string | null;
  status: string;
  statusKey: string;
  priority: string;
};

export type PriorityColumn = {
  id: string;
  name: string;
  rows: BoardRow[];
};

/** Wider than one column so Picker can sit off to the right until the list is scrolled. */
const PRIORITY_COLS = "grid-cols-[3.125rem_minmax(8rem,1.4fr)_3.25rem_minmax(6.5rem,1fr)]";
const BOXED_COLS = "grid-cols-[3.25rem_minmax(0,1fr)_5rem]";

/** One selected row on the whole board. A second click clears it. */
export function PriorityColumns({
  columns,
  boxed,
  selected,
  onSelect,
}: {
  columns: PriorityColumn[];
  boxed: BoardRow[];
  selected: string | null;
  onSelect: (rowId: string) => void;
}) {
  function onRowClick(rowId: string) {
    onSelect(rowId);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        className="grid min-h-0 flex-[3] gap-2"
        style={{ gridTemplateColumns: `repeat(${Math.max(columns.length, 1)}, minmax(0, 1fr))` }}
      >
        {columns.map((column) => (
          <section
            key={column.id}
            className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-stone-300 bg-white"
          >
            <h2 className="shrink-0 border-b border-stone-300 bg-stone-200 px-2 py-1 text-[13px] font-medium">
              {column.name}
            </h2>
            <div className="min-h-0 flex-1 overflow-auto">
              {column.rows.length === 0 ? (
                <p className="px-2 py-1 text-xs text-stone-500">No shipments</p>
              ) : (
                <div className="min-w-[26rem]">
                  <div
                    className={`sticky top-0 z-10 grid ${PRIORITY_COLS} gap-1.5 border-b border-stone-300 bg-white px-2 py-1 text-[11px] text-stone-500`}
                  >
                    <span>Shipment</span>
                    <span>Customer</span>
                    <span>Status</span>
                    <span>Picker</span>
                  </div>
                  <div className="space-y-1 p-1.5">
                    {column.rows.map((row) => (
                      <BoardLine
                        key={row.id}
                        cols={PRIORITY_COLS}
                        on={selected === row.id}
                        onClick={() => onRowClick(row.id)}
                      >
                        <span className="tabular-nums">{row.shipmentNo}</span>
                        <span className="min-w-0 truncate">{row.customer}</span>
                        <span className={`truncate ${row.statusKey === "pending" ? "text-red-700" : ""}`}>
                          {row.status}
                        </span>
                        <span className="min-w-0 truncate">{row.picker}</span>
                      </BoardLine>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        ))}
      </div>
      <section className="mt-2 flex min-h-0 flex-[2] flex-col overflow-hidden rounded-lg border border-stone-300 bg-white">
        <h2 className="shrink-0 border-b border-stone-300 bg-stone-200 px-2 py-1 text-[13px] font-medium">
          Boxed & Ready
        </h2>
        <div className={`grid shrink-0 ${BOXED_COLS} gap-1.5 border-b border-stone-300 px-2 py-1 text-[11px] text-stone-500`}>
          <span>Shipment</span>
          <span>Customer</span>
          <span>Priority</span>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-1.5">
          {boxed.length === 0 ? (
            <p className="px-1 py-1 text-xs text-stone-500">No shipments</p>
          ) : (
            <div className="space-y-1">
              {boxed.map((row) => (
                <BoardLine key={row.id} cols={BOXED_COLS} on={selected === row.id} onClick={() => onRowClick(row.id)}>
                  <span className="tabular-nums">{row.shipmentNo}</span>
                  <span className="min-w-0 truncate">{row.customer}</span>
                  <span className="truncate">{row.priority || "—"}</span>
                </BoardLine>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function BoardLine({
  cols,
  on,
  onClick,
  children,
}: {
  cols: string;
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className={`grid cursor-pointer ${cols} gap-1.5 border px-2 py-1 text-xs ${
        on
          ? "border-teal-700 bg-teal-100 shadow-[inset_3px_0_0_#0f766e]"
          : "border-stone-300 even:bg-stone-100"
      }`}
      onClick={onClick}
    >
      {children}
    </div>
  );
}
