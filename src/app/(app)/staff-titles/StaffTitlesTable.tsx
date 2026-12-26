"use client";

import { useState, useTransition } from "react";
import { DismissNote } from "@/components/DismissNote";
import { FitList } from "@/components/list/FitList";
import { SelectableRow, RowButtons, useList, useListRow } from "@/components/list/ListTable";
import { TITLE_AREAS, type TitleArea } from "@/lib/staff-duty";
import { toSentenceCase } from "@/lib/text-case";
import { deleteStaffTitle, updateStaffTitle } from "./actions";

export type StaffTitleRow = { id: string; name: string; area: TitleArea; description: string };

function areaLabel(area: TitleArea) {
  return TITLE_AREAS.find((choice) => choice.id === area)?.label ?? area;
}

export function StaffTitlesTable({ rows }: { rows: StaffTitleRow[] }) {
  return (
    <FitList
      items={rows}
      getKey={(r) => r.id}
      stretch
      thead={
        <thead>
          <tr className="text-stone-500">
            <th className="py-1">Title</th>
            <th>Menu</th>
            <th>Description</th>
            <th></th>
          </tr>
        </thead>
      }
      renderRow={(r) => <TitleRow row={r} />}
    />
  );
}

function TitleRow({ row }: { row: StaffTitleRow }) {
  const [name, setName] = useState(row.name);
  const [area, setArea] = useState<TitleArea>(row.area);
  const [description, setDescription] = useState(row.description);
  const [, start] = useTransition();
  const [job, setJob] = useState<null | "save" | "delete">(null);
  const [err, setErr] = useState<string | null>(null);
  const list = useList();
  const dirty = name !== row.name || area !== row.area || description !== row.description;

  function persist() {
    return new Promise<boolean>((resolve) => {
      setJob("save");
      start(async () => {
        try {
          const message = await updateStaffTitle(row.id, name, area, description);
          if (message) {
            setErr(message);
            resolve(false);
          } else {
            setErr(null);
            list.finishEdit(row.id);
            resolve(true);
          }
        } finally {
          setJob(null);
        }
      });
    });
  }

  const { editing, requestEdit, requestCancel } = useListRow(row.id, {
    dirty,
    revert: () => {
      setName(row.name);
      setArea(row.area);
      setDescription(row.description);
      setErr(null);
    },
    save: persist,
  });

  return (
    <SelectableRow id={row.id}>
      <td className="py-1.5">
        {editing ? (
          <input
            className="rounded border px-1 py-0.5"
            value={name}
            aria-label="Title"
            onChange={(e) => setName(toSentenceCase(e.target.value))}
          />
        ) : (
          row.name
        )}
      </td>
      <td>
        {editing ? (
          <select
            className="rounded border px-1 py-0.5"
            value={area}
            aria-label="Menu"
            onChange={(e) => setArea(e.target.value as TitleArea)}
          >
            {TITLE_AREAS.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.label}
              </option>
            ))}
          </select>
        ) : (
          areaLabel(row.area)
        )}
      </td>
      <td className="max-w-72 py-1.5 text-stone-600">
        {editing ? (
          <input
            className="w-full min-w-48 rounded border px-1 py-0.5 text-stone-900"
            value={description}
            aria-label="Description"
            onChange={(e) => setDescription(toSentenceCase(e.target.value))}
          />
        ) : (
          row.description || "—"
        )}
      </td>
      <td className="py-1">
        <RowButtons
          editing={editing}
          dirty={dirty}
          saving={job === "save"}
          deleting={job === "delete"}
          onEdit={requestEdit}
          onSave={() => void persist()}
          onCancel={requestCancel}
          onDelete={() => {
            if (!confirm(`Delete ${row.name}?`)) return;
            setJob("delete");
            start(async () => {
              try {
                const message = await deleteStaffTitle(row.id);
                if (message) setErr(message);
              } finally {
                setJob(null);
              }
            });
          }}
        />
        {err ? <DismissNote onDismiss={() => setErr(null)}>{err}</DismissNote> : null}
      </td>
    </SelectableRow>
  );
}
