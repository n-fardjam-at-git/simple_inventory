"use client";

import { useState, useTransition } from "react";
import { DismissNote } from "@/components/DismissNote";
import { NumericInput } from "@/components/NumericInput";
import { SelectableRow, RowButtons, useList, useListRow } from "@/components/list/ListTable";
import type { AnalysisParameter } from "@/lib/analysis-parameters";
import { updateAnalysisParameter } from "./actions";

/** One parameter. Edit changes the days; Save and Cancel appear after it changes. */
export function ParameterRow({ row }: { row: AnalysisParameter }) {
  const [text, setText] = useState(String(row.value));
  const [seen, setSeen] = useState(row.value);
  const [, start] = useTransition();
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const list = useList();
  const dirty = text.trim() !== String(row.value);

  // A reset or another save changed the stored value: show it.
  if (seen !== row.value) {
    setSeen(row.value);
    setText(String(row.value));
  }

  function persist() {
    return new Promise<boolean>((resolve) => {
      if (saving) {
        resolve(false);
        return;
      }
      setSaving(true);
      start(async () => {
        try {
          const message = await updateAnalysisParameter(row.key, text.trim() === "" ? NaN : Number(text));
          if (message) {
            setErr(message);
            resolve(false);
          } else {
            setErr(null);
            list.finishEdit(row.key);
            resolve(true);
          }
        } finally {
          setSaving(false);
        }
      });
    });
  }

  const { editing, requestEdit, requestCancel } = useListRow(row.key, {
    dirty,
    revert: () => {
      setText(String(row.value));
      setErr(null);
    },
    save: persist,
  });

  return (
    <SelectableRow id={row.key}>
      <td className="py-1.5 font-medium text-stone-900">{row.label}</td>
      <td className="max-w-72 py-1.5 text-stone-600">{row.description}</td>
      <td className="py-1.5 tabular-nums">
        {editing ? (
          <NumericInput
            className="w-20 rounded border px-1 py-0.5"
            value={text}
            aria-label={`${row.label} days`}
            onChange={(e) => setText(e.target.value)}
          />
        ) : (
          <span className={row.value === row.default_value ? "" : "font-medium text-stone-900"}>
            {row.value}
          </span>
        )}
      </td>
      <td className="py-1.5 tabular-nums text-stone-500">{row.default_value}</td>
      <td className="py-1">
        <RowButtons
          editing={editing}
          dirty={dirty}
          saving={saving}
          onEdit={requestEdit}
          onSave={() => void persist()}
          onCancel={requestCancel}
        />
        {err ? <DismissNote onDismiss={() => setErr(null)}>{err}</DismissNote> : null}
      </td>
    </SelectableRow>
  );
}
