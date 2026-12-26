"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Btn } from "@/components/ui";
import { AddForm } from "@/components/AddForm";
import { CasedInput } from "@/components/CasedInput";
import { DismissNote } from "@/components/DismissNote";
import { TITLE_AREAS } from "@/lib/staff-duty";
import { addStaffTitle } from "./actions";

export function NewTitleForm() {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);

  return (
    <AddForm
      action={async (formData) => {
        const message = await addStaffTitle(formData);
        if (typeof message === "string" && message) {
          setErr(message);
          return message;
        }
        setErr(null);
        router.refresh();
      }}
      className="flex shrink-0 flex-wrap items-center gap-2 text-sm"
    >
      <CasedInput
        name="name"
        required
        aria-label="Title"
        placeholder="Title"
        className="rounded border px-2 py-1"
      />
      <select name="area" required aria-label="Menu" className="rounded border px-2 py-1" defaultValue="">
        <option value="" disabled>
          Menu
        </option>
        {TITLE_AREAS.map((choice) => (
          <option key={choice.id} value={choice.id}>
            {choice.label}
          </option>
        ))}
      </select>
      <CasedInput
        name="description"
        aria-label="Description"
        placeholder="Description"
        className="min-w-56 flex-1 rounded border px-2 py-1"
      />
      <Btn type="submit">Add</Btn>
      {err ? <DismissNote onDismiss={() => setErr(null)}>{err}</DismissNote> : null}
    </AddForm>
  );
}
