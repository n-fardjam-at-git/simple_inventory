"use client";

import { useState, useTransition } from "react";
import { ComboBox } from "@/components/ComboBox";
import { DismissNote } from "@/components/DismissNote";
import { FitList } from "@/components/list/FitList";
import { SelectableRow, RowButtons, useList, useListRow } from "@/components/list/ListTable";
import { updateShipmentMethod } from "./actions";

export type ShipmentMethodRow = {
  id: string;
  shipper: string | null;
  method: string;
  priority_id: string | null;
  priority: string;
  is_active: boolean;
};

export function ShipmentMethodsTable({
  rows,
  priorities,
}: {
  rows: ShipmentMethodRow[];
  priorities: { id: string; name: string }[];
}) {
  return (
    <FitList
      items={rows}
      getKey={(row) => row.id}
      stretch
      thead={
        <thead>
          <tr className="text-stone-500">
            <th className="py-1">Shipper</th>
            <th>Method</th>
            <th>Priority</th>
            <th>Active</th>
            <th></th>
          </tr>
        </thead>
      }
      renderRow={(row) => <MethodRow row={row} priorities={priorities} />}
    />
  );
}

function MethodRow({
  row,
  priorities,
}: {
  row: ShipmentMethodRow;
  priorities: { id: string; name: string }[];
}) {
  const [shipper, setShipper] = useState(row.shipper ?? "");
  const [method, setMethod] = useState(row.method);
  const [priorityId, setPriorityId] = useState(row.priority_id ?? "");
  const [active, setActive] = useState(row.is_active);
  const [, start] = useTransition();
  const [job, setJob] = useState<null | "save">(null);
  const [err, setErr] = useState<string | null>(null);
  const list = useList();
  const options = priorities.map((priority) => ({ id: priority.id, label: priority.name }));
  const dirty =
    shipper !== (row.shipper ?? "") ||
    method !== row.method ||
    priorityId !== (row.priority_id ?? "") ||
    active !== row.is_active;

  function persist() {
    return new Promise<boolean>((resolve) => {
      setJob("save");
      start(async () => {
        try {
          const message = await updateShipmentMethod(row.id, {
            shipper,
            method,
            priorityId,
            isActive: active,
          });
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
      setShipper(row.shipper ?? "");
      setMethod(row.method);
      setPriorityId(row.priority_id ?? "");
      setActive(row.is_active);
      setErr(null);
    },
    save: persist,
  });

  return (
    <SelectableRow id={row.id} dimmed={!row.is_active}>
      <td className="py-1.5">
        {editing ? (
          <input
            className="w-28 rounded border px-1 py-0.5"
            value={shipper}
            aria-label="Shipper"
            placeholder="Shipper"
            onChange={(e) => setShipper(e.target.value)}
          />
        ) : (
          row.shipper || "—"
        )}
      </td>
      <td>
        {editing ? (
          <input
            className="w-full rounded border px-1 py-0.5"
            value={method}
            aria-label="Method"
            onChange={(e) => setMethod(e.target.value)}
          />
        ) : (
          row.method
        )}
      </td>
      <td>
        {editing ? (
          <ComboBox
            required
            clearable={false}
            placeholder="Priority"
            aria-label="Priority"
            className="w-36 rounded border px-1 py-0.5"
            value={priorityId}
            onChange={setPriorityId}
            options={options}
          />
        ) : (
          row.priority || "—"
        )}
      </td>
      <td>
        {editing ? (
          <label className="text-xs">
            <input
              type="checkbox"
              className="mr-1"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />
            Active
          </label>
        ) : row.is_active ? (
          "Active"
        ) : (
          "Inactive"
        )}
      </td>
      <td className="py-1">
        <RowButtons
          editing={editing}
          dirty={dirty}
          saving={job === "save"}
          onEdit={requestEdit}
          onSave={() => void persist()}
          onCancel={requestCancel}
        />
        {err ? <DismissNote onDismiss={() => setErr(null)}>{err}</DismissNote> : null}
      </td>
    </SelectableRow>
  );
}
