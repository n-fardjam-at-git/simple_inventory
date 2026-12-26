"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { NavCount, NavMarks, onMenuLeaveClick, onNamedTabClick, type NavEntry } from "@/components/layout/MainNav";
import { useStaffNav } from "@/components/layout/StaffNav";
import { PickListCount } from "@/components/pick/PickListNav";

/** Landing picture for each menu group. A group with no picture is a plain card. */
const PICTURES: Record<string, string> = {
  Stock: "/landing/stock.jpg",
  Sales: "/landing/orders.png",
  Shipping: "/landing/shipping.jpg",
  Accounting: "/landing/accounting.jpg",
  Production: "/landing/production.jpg",
  References: "/landing/references.jpg",
  Settings: "/landing/settings.jpg",
};

export function DashboardMenu() {
  const { entries, userId } = useStaffNav();
  const groups = entries.filter((entry): entry is Extract<NavEntry, { kind: "group" }> => entry.kind === "group");
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  /** A click closed this card while the pointer was still on it. Cleared on leave. */
  const [held, setHeld] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpen(null);
  }, [pathname]);

  useEffect(() => {
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(null);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(null);
        setHeld(hover);
      }
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [hover]);

  if (groups.length === 0) {
    return <p className="text-sm text-stone-500">Nothing is open for this login.</p>;
  }

  return (
    <div ref={rootRef} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {groups.map((group) => {
        const shown = open === group.label || (hover === group.label && held !== group.label);
        const src = PICTURES[group.label];
        const badge = group.items.reduce((sum, item) => sum + (item.badge ?? 0), 0);
        const pickList = group.items.some((item) => item.pickList);
        return (
          <div
            key={group.label}
            className={`relative aspect-[4/3] cursor-pointer overflow-hidden rounded-lg border border-stone-300 bg-stone-100 ${
              shown ? "z-20 ring-2 ring-stone-400" : ""
            }`}
            onMouseEnter={() => setHover(group.label)}
            onMouseLeave={() => {
              setHover((current) => (current === group.label ? null : current));
              setHeld((current) => (current === group.label ? null : current));
            }}
            onClick={() => {
              if (open === group.label) {
                setOpen(null);
                setHeld(group.label);
              } else {
                setOpen(group.label);
                setHeld(null);
              }
            }}
          >
            {src ? (
              <Image src={src} alt="" fill className="object-cover" sizes="(min-width: 1024px) 400px, 50vw" />
            ) : null}
            <span className="relative z-10 flex items-center px-4 pt-3 text-sm font-medium text-stone-800">
              {group.label}
              <NavCount count={badge} />
              {pickList ? <PickListCount userId={userId} /> : null}
            </span>
            {shown ? (
              <div className="absolute inset-x-0 top-8 bottom-2 z-20 flex items-center justify-center px-3">
                <div
                  className="max-h-full overflow-y-auto rounded-md border border-stone-200 bg-white py-1 shadow-sm"
                  onClick={(event) => event.stopPropagation()}
                >
                  {group.items.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      target={item.newTab ? "_blank" : undefined}
                      rel={item.newTab ? "noreferrer" : undefined}
                      className="flex items-center whitespace-nowrap px-3 py-1.5 text-sm text-stone-700 hover:bg-stone-100"
                      onClick={(event) => {
                        event.stopPropagation();
                        if (item.newTab) {
                          onNamedTabClick(event, item.href);
                          setOpen(null);
                          setHover(null);
                          setHeld(null);
                          return;
                        }
                        onMenuLeaveClick(event, item.href, (href) => {
                          setOpen(null);
                          setHover(null);
                          setHeld(null);
                          router.push(href);
                        });
                      }}
                    >
                      {item.label}
                      <NavMarks item={item} userId={userId} />
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
