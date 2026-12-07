"use client";

import { useEffect, useState } from "react";
import { loadPickBranches } from "@/app/(app)/pick-list/actions";
import { countPickBranches, pickedOrderIds } from "@/lib/pick-list";
import { clearPickStorage, usePickList } from "./usePickList";

/** The count beside Pick list and on Shipping: one per parent list, not per product. */
export function PickListCount({ userId }: { userId: string }) {
  const { list, ready } = usePickList(userId);
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!ready) return;
    const ids = [...new Set(pickedOrderIds(list))];
    if (!ids.length) {
      setCount(0);
      return;
    }
    let alive = true;
    void loadPickBranches(ids).then((rows) => {
      if (!alive) return;
      setCount("error" in rows ? 0 : countPickBranches(list, rows));
    });
    return () => {
      alive = false;
    };
  }, [ready, list]);

  if (!ready || count === 0) return null;
  return (
    <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-stone-900 px-1.5 text-xs font-medium text-white tabular-nums">
      {count}
    </span>
  );
}

/** Sign out. The pick list lasts until then. */
export function SignOutButton() {
  return (
    <button
      className="rounded border border-stone-300 px-2 py-1 hover:bg-stone-100"
      type="submit"
      onClick={() => clearPickStorage()}
    >
      Sign out
    </button>
  );
}
