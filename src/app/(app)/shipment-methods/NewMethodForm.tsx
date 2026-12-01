"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Btn } from "@/components/ui";
import { AddForm } from "@/components/AddForm";
import { ComboBox } from "@/components/ComboBox";
import { DismissNote } from "@/components/DismissNote";
import { addShipmentMethod } from "./actions";

export function NewMethodForm({ priorities }: { priorities: { id: string; name: string }[] }) {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [shipper, setShipper] = useState("");
  const [method, setMethod] = useState("");
  const [priorityId, setPriorityId] = useState("");
  const [active, setActive] = useState(true);

  return (
    <AddForm
      action={async (formData) => {
        const message = await addShipmentMethod(formData);
        if (typeof message === "string" && message) {
          setErr(message);
          return message;
        }
        setErr(null);
        setShipper("");
        setMethod("");
        setPriorityId("");
        setActive(true);
        router.refresh();
      }}
      className="flex shrink-0 flex-wrap items-center gap-2 text-sm"
    >
      <input
        name="shipper"
        aria-label="Shipper"
        placeholder="Shipper"
        className="w-28 rounded border px-2 py-1"
        value={shipper}
        onChange={(e) => setShipper(e.target.value)}
      />
      <input
        name="method"
        required
        aria-label="Method"
        placeholder="Method"
        className="rounded border px-2 py-1"
        value={method}
        onChange={(e) => setMethod(e.target.value)}
      />
      <ComboBox
        name="priority_id"
        required
        clearable={false}
        placeholder="Priority"
        aria-label="Priority"
        className="w-36 rounded border px-2 py-1"
        value={priorityId}
        onChange={setPriorityId}
        options={priorities.map((priority) => ({ id: priority.id, label: priority.name }))}
      />
      <label className="text-xs">
        <input
          type="checkbox"
          name="is_active"
          className="mr-1"
          checked={active}
          onChange={(e) => setActive(e.target.checked)}
        />
        Active
      </label>
      <Btn type="submit">Add</Btn>
      {err ? <DismissNote onDismiss={() => setErr(null)}>{err}</DismissNote> : null}
    </AddForm>
  );
}
