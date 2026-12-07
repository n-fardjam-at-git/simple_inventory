"use client";

import { createContext, useContext } from "react";
import type { NavEntry } from "@/components/layout/MainNav";

type StaffNavValue = { entries: NavEntry[]; userId: string };

const StaffNavContext = createContext<StaffNavValue>({ entries: [], userId: "" });

/** The same menu the header built for this login, so the dashboard cards stay in step with it. */
export function StaffNavProvider({
  entries,
  userId,
  children,
}: StaffNavValue & { children: React.ReactNode }) {
  return <StaffNavContext.Provider value={{ entries, userId }}>{children}</StaffNavContext.Provider>;
}

export function useStaffNav() {
  return useContext(StaffNavContext);
}
