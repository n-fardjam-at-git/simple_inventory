import type { OpenCutting } from "@/lib/products";

/** The same read-only list inventory shows under a product. Nothing is saved. */
export function OpenCuttings({ cuttings }: { cuttings: OpenCutting[] }) {
  if (!cuttings.length) return null;
  return (
    <label className="mt-1 flex items-center gap-1 text-xs font-light text-stone-500">
      Open cuttings
      <select
        className="min-w-0 rounded border border-stone-300 bg-white px-1 py-0.5 text-xs tabular-nums text-stone-700"
        defaultValue={String(cuttings[0].orderNum)}
        aria-label="Open cuttings"
      >
        {cuttings.map((c) => (
          <option key={c.orderNum} value={c.orderNum}>
            {c.arrivalDate ? `${c.arrivalDate} • ${c.orderNum}` : String(c.orderNum)}
          </option>
        ))}
      </select>
    </label>
  );
}
