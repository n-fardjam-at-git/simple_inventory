"use client";

import { useState, useTransition } from "react";
import { DismissNote } from "@/components/DismissNote";
import { Busy } from "@/components/WorkingBeside";
import { FitList, FitPage } from "@/components/list/FitList";
import { PageTitle } from "@/components/ui";
import type { AnalysisParameter } from "@/lib/analysis-parameters";
import { resetAnalysisParameters } from "./actions";
import { ParameterRow } from "./ParameterRow";

/** The days the Sales analysis reorder columns use. Each row keeps its default beside the value. */
export function AnalysisParametersWorkspace({ rows }: { rows: AnalysisParameter[] }) {
  const [, start] = useTransition();
  const [resetting, setResetting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const changed = rows.some((row) => row.value !== row.default_value);

  function reset() {
    if (resetting) return;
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
  }

  return (
    <div>
      <PageTitle
        title="Analysis parameters"
        actions={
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
        }
      />
      {err ? (
        <DismissNote className="mb-3 text-sm text-red-700" onDismiss={() => setErr(null)}>
          {err}
        </DismissNote>
      ) : null}
      <FitPage>
        <FitList
          items={rows}
          getKey={(row) => row.key}
          stretch
          thead={
            <thead>
              <tr className="text-stone-500">
                <th className="py-1">Parameter</th>
                <th>Description</th>
                <th>Days</th>
                <th>Default</th>
                <th></th>
              </tr>
            </thead>
          }
          renderRow={(row) => <ParameterRow row={row} />}
        />
      </FitPage>
    </div>
  );
}
