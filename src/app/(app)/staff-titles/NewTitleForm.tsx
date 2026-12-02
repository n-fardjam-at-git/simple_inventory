"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Btn } from "@/components/ui";
import { AddForm } from "@/components/AddForm";
import { CasedInput } from "@/components/CasedInput";
import { DismissNote } from "@/components/DismissNote";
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
      <Btn type="submit">Add</Btn>
      {err ? <DismissNote onDismiss={() => setErr(null)}>{err}</DismissNote> : null}
    </AddForm>
  );
}
