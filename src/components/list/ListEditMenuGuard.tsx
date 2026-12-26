"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { leaveOpenListEdits, listEditOpen, syncListEditingFlag } from "@/components/list/ListTable";

/** While a Fit List row is in edit, the main menu asks before it cancels that edit. */
export function ListEditMenuGuard() {
  const router = useRouter();

  useEffect(() => {
    syncListEditingFlag();

    function onClick(event: MouseEvent) {
      if (event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      if (!listEditOpen()) return;
      const target = event.target as HTMLElement | null;
      if (!target) return;

      const signOut = target.closest("header button[type='submit']");
      const link = target.closest("header nav a[href]") as HTMLAnchorElement | null;
      const group = target.closest("header nav button");
      if (!signOut && !link && !group) return;
      if (link?.target === "_blank") return;

      event.preventDefault();
      event.stopPropagation();

      const href = link?.getAttribute("href");
      const form = signOut instanceof HTMLButtonElement ? signOut.form : null;
      const groupButton = group instanceof HTMLButtonElement ? group : null;

      leaveOpenListEdits(() => {
        if (form) {
          form.requestSubmit();
          return;
        }
        if (href) {
          router.push(href);
          return;
        }
        groupButton?.click();
      });
    }

    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [router]);

  return null;
}
