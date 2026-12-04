"use client";

import { usePathname } from "next/navigation";

/** The picking board is four columns, so its tab is wider. Every other page stays at 1280px. A customer home is the showroom photo, full width under the menu. */
export function AppMain({
  customerHome,
  children,
}: {
  customerHome: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  if (customerHome && pathname === "/") {
    return <main className="h-full min-h-0 w-full">{children}</main>;
  }
  const wide = pathname === "/picking-board";
  return (
    <main
      className={`mx-auto w-full px-4 py-6 print:max-w-none print:p-0 ${wide ? "max-w-[1800px]" : "max-w-7xl"}`}
    >
      {children}
    </main>
  );
}
