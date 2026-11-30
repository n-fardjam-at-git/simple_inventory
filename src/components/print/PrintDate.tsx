"use client";

import { useEffect, useState } from "react";

/**
 * Today's date on this computer, as MM/DD/YYYY. With `withTime`, the time follows as h:mm AM.
 * Filled right after mount. Not saved.
 */
export function PrintDate({ label = "Date", withTime = false }: { label?: string; withTime?: boolean }) {
  const [text, setText] = useState("");

  useEffect(() => {
    const now = new Date();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    let stamp = `${mm}/${dd}/${now.getFullYear()}`;
    if (withTime) {
      const hour = now.getHours();
      const minute = String(now.getMinutes()).padStart(2, "0");
      stamp = `${stamp} ${hour % 12 || 12}:${minute} ${hour >= 12 ? "PM" : "AM"}`;
    }
    setText(stamp);
  }, [withTime]);

  return (
    <span className="tabular-nums">
      {label ? <span className="text-stone-500">{label} </span> : null}
      {text}
    </span>
  );
}
