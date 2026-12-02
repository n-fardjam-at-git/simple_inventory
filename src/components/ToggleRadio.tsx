"use client";

/**
 * A radio look that is a button. A real radio above a season box loses the
 * click to that box's suggestion list.
 */
function Mark({ checked }: { checked: boolean }) {
  return (
    <span aria-hidden className="mr-1 grid h-[13px] w-[13px] shrink-0 place-items-center rounded-full border border-stone-600">
      {checked ? <span className="h-[7px] w-[7px] rounded-full bg-stone-800" /> : null}
    </span>
  );
}

/** Turns off when it is clicked again. Each one stands alone, so two can be on. */
export function ToggleRadio({
  label,
  checked,
  onToggle,
  className = "text-stone-800",
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`relative z-20 inline-flex items-center border-0 bg-transparent p-0 text-left ${className}`}
      aria-pressed={checked}
      onClick={onToggle}
    >
      <Mark checked={checked} />
      {label}
    </button>
  );
}

/** One of a set. Clicking the selected one leaves it on. */
export function ChoiceRadio({
  label,
  checked,
  onSelect,
  className = "text-stone-800",
}: {
  label: string;
  checked: boolean;
  onSelect: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`relative z-20 inline-flex items-center border-0 bg-transparent p-0 text-left ${className}`}
      aria-pressed={checked}
      onClick={onSelect}
    >
      <Mark checked={checked} />
      {label}
    </button>
  );
}
