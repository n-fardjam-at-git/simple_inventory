"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { leaveOpenListEdits, listEditOpen } from "@/components/list/ListTable";
import { PickListCount } from "@/components/pick/PickListNav";

export type NavLinkItem = {
  href: string;
  label: string;
  /** A server count, such as submitted drafts. */
  badge?: number;
  /** The pick-list count kept in this browser. */
  pickList?: boolean;
  /** Opens in one named tab. Choosing it again reloads that tab and brings it forward. */
  newTab?: boolean;
};

export type NavEntry =
  | { kind: "link"; item: NavLinkItem }
  | { kind: "group"; label: string; items: NavLinkItem[] };

function isCurrent(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function NavCount({ count }: { count?: number }) {
  if (!count || count <= 0) return null;
  return (
    <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-stone-900 px-1.5 text-xs font-medium text-white tabular-nums">
      {count}
    </span>
  );
}

export function NavMarks({ item, userId }: { item: NavLinkItem; userId: string }) {
  return (
    <>
      <NavCount count={item.badge} />
      {item.pickList ? <PickListCount userId={userId} /> : null}
    </>
  );
}

const ITEM =
  "inline-flex items-center rounded px-2 py-1 text-sm text-stone-700 hover:bg-stone-100";

/** One browsing tab per address. A tab already there is reloaded and focused. */
function openNamedTab(href: string) {
  const name = `app-${href.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")}`;
  const win = window.open("", name);
  if (!win) return;
  try {
    const path = win.location.pathname;
    if (win.location.href === "about:blank") win.location.href = href;
    else if (path === href || path.startsWith(`${href}/`)) win.location.reload();
    else win.location.href = href;
    win.focus();
  } catch {
    window.open(href, name)?.focus();
  }
}

export function onNamedTabClick(event: ReactMouseEvent<HTMLAnchorElement>, href: string) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
  event.preventDefault();
  openNamedTab(href);
}

/** A menu link leaves an open row edit only after the list confirms. */
export function onMenuLeaveClick(
  event: ReactMouseEvent<HTMLAnchorElement>,
  href: string,
  go: (href: string) => void,
) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
  if (!listEditOpen()) return;
  event.preventDefault();
  leaveOpenListEdits(() => go(href));
}

export function MainNav({ entries, userId }: { entries: NavEntry[]; userId: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setOpen(null);
  }, [pathname]);

  useEffect(() => {
    function onPointer(event: MouseEvent) {
      if (!navRef.current?.contains(event.target as Node)) setOpen(null);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(null);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <nav ref={navRef} className="mx-auto flex max-w-7xl flex-wrap items-center gap-1 px-4 pb-3">
      {entries.map((entry) => {
        if (entry.kind === "link") {
          const current = isCurrent(pathname, entry.item.href);
          return (
            <Link
              key={entry.item.href}
              href={entry.item.href}
              target={entry.item.newTab ? "_blank" : undefined}
              rel={entry.item.newTab ? "noreferrer" : undefined}
              className={`${ITEM} ${current ? "bg-stone-100 font-medium text-stone-900" : ""}`}
              aria-current={current ? "page" : undefined}
              onClick={(event) => onMenuLeaveClick(event, entry.item.href, (href) => router.push(href))}
            >
              {entry.item.label}
              <NavMarks item={entry.item} userId={userId} />
            </Link>
          );
        }

        const current = entry.items.some((item) => isCurrent(pathname, item.href));
        const shown = open === entry.label;
        const badge = entry.items.reduce((sum, item) => sum + (item.badge ?? 0), 0);
        const pickList = entry.items.some((item) => item.pickList);
        return (
          <div key={entry.label} className="relative">
            <button
              type="button"
              className={`${ITEM} ${shown || current ? "bg-stone-100 font-medium text-stone-900" : ""}`}
              aria-expanded={shown}
              aria-haspopup="true"
              onClick={() => setOpen(shown ? null : entry.label)}
            >
              {entry.label}
              <NavCount count={badge} />
              {pickList ? <PickListCount userId={userId} /> : null}
              <span aria-hidden className="ml-1 text-[10px] text-stone-400">
                {shown ? "▴" : "▾"}
              </span>
            </button>
            {shown ? (
              <div className="absolute left-0 top-full z-40 mt-1 w-max min-w-44 rounded-md border border-stone-200 bg-white py-1 shadow-sm">
                {entry.items.map((item) => {
                  const here = isCurrent(pathname, item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      target={item.newTab ? "_blank" : undefined}
                      rel={item.newTab ? "noreferrer" : undefined}
                      className={`flex items-center whitespace-nowrap px-3 py-1.5 text-sm hover:bg-stone-100 ${
                        here ? "bg-stone-100 font-medium text-stone-900" : "text-stone-700"
                      }`}
                      aria-current={here ? "page" : undefined}
                      onClick={(event) => {
                        if (item.newTab) {
                          onNamedTabClick(event, item.href);
                          setOpen(null);
                          return;
                        }
                        onMenuLeaveClick(event, item.href, (href) => {
                          setOpen(null);
                          router.push(href);
                        });
                      }}
                    >
                      {item.label}
                      <NavMarks item={item} userId={userId} />
                    </Link>
                  );
                })}
              </div>
            ) : null}
          </div>
        );
      })}
    </nav>
  );
}
