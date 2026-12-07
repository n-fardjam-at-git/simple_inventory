"use client";

import { useEffect, useRef, useState, useTransition, type RefObject } from "react";
import { createPortal } from "react-dom";
import { DismissNote } from "@/components/DismissNote";
import { Busy } from "@/components/WorkingBeside";
import { Card } from "@/components/ui";
import { ListTable, useList } from "@/components/list/ListTable";
import type { AnalysisParameter } from "@/lib/analysis-parameters";
import { ParameterRow } from "../analysis-parameters/ParameterRow";
import { resetAnalysisParameters } from "../analysis-parameters/actions";

/** The analysis parameters, edited from the gear on Sales analysis. Writes the same table as Settings. */
export function ParametersCard({
  rows,
  onClose,
}: {
  rows: AnalysisParameter[] | null;
  onClose: () => void;
}) {
  const leaveRef = useRef<(after: () => void) => void>((after) => after());

  function close() {
    leaveRef.current(onClose);
  }

  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-transparent p-4"
      onClick={close}
    >
      <Card className="max-h-[80vh] w-full max-w-3xl overflow-auto shadow-lg" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="font-medium">Analysis parameters</p>
          <button
            type="button"
            className="rounded border border-stone-300 px-2.5 py-1 text-lg leading-none text-stone-700 hover:bg-stone-100"
            aria-label="Close"
            onClick={close}
          >
            ×
          </button>
        </div>
        {rows == null ? (
          <DismissNote className="text-sm text-red-700">
            Run the analysis parameters SQL (0085) in the editor, then open this again.
          </DismissNote>
        ) : (
          <ListTable
            footer={
              <CardFooter
                changed={rows.some((row) => row.value !== row.default_value)}
                leaveRef={leaveRef}
              />
            }
          >
            <thead>
              <tr className="text-stone-500">
                <th className="py-1">Parameter</th>
                <th>Description</th>
                <th>Days</th>
                <th>Default</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <ParameterRow key={row.key} row={row} />
              ))}
            </tbody>
          </ListTable>
        )}
      </Card>
    </div>,
    document.body,
  );
}

function CardFooter({
  changed,
  leaveRef,
}: {
  changed: boolean;
  leaveRef: RefObject<(after: () => void) => void>;
}) {
  const { tryLeave } = useList();
  const [, start] = useTransition();
  const [resetting, setResetting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    leaveRef.current = tryLeave;
  }, [leaveRef, tryLeave]);

  function reset() {
    if (resetting) return;
    tryLeave(() => {
      if (!confirm("Set every parameter back to its default?")) return;
      setErr(null);
      setResetting(true);
      start(async () => {
        try {
          const message = await resetAnalysisParameters();
          if (message) setErr(message);
        } finally {
          setResetting(false);
        }
      });
    });
  }

  return (
    <div className="flex items-center justify-end gap-3 pt-2">
      {err ? (
        <DismissNote className="mr-auto text-xs text-red-700" onDismiss={() => setErr(null)}>
          {err}
        </DismissNote>
      ) : null}
      <Busy on={resetting}>
        <button
          type="button"
          className="rounded border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-800 hover:bg-stone-50 disabled:opacity-40"
          disabled={!changed}
          title={changed ? "Set every value back to its default" : "Every value is at its default"}
          onClick={reset}
        >
          Reset to defaults
        </button>
      </Busy>
    </div>
  );
}
