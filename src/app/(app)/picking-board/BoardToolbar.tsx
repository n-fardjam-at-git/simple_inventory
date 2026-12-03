"use client";

import { useEffect } from "react";

const FIVE_MINUTES = 5 * 60 * 1000;

/** Close leaves the tab. Refresh reloads it, and so does the open tab every 5 minutes. */
export function BoardToolbar({ onPick }: { onPick: (() => void) | null }) {
  useEffect(() => {
    const id = window.setInterval(() => window.location.reload(), FIVE_MINUTES);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-lg font-medium">Picking & shipment Board</h1>
      <div className="flex gap-2">
        {onPick ? (
          <button
            type="button"
            className="relative h-9 overflow-hidden rounded-lg border border-[#FDE68A]/60 bg-[linear-gradient(135deg,#F59E0B,#D97706)] px-4 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(217,119,6,0.28)]"
            onClick={onPick}
          >
            <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/30 to-transparent" />
            <span className="relative">Pick</span>
          </button>
        ) : null}
        <button
          type="button"
          className="rounded bg-stone-900 px-3 py-1.5 text-sm text-white hover:bg-stone-800"
          onClick={() => window.location.reload()}
        >
          Refresh
        </button>
        <button
          type="button"
          className="rounded border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-800 hover:bg-stone-50"
          onClick={() => window.close()}
        >
          Close
        </button>
      </div>
    </div>
  );
}
