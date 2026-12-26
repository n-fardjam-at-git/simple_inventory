/** A person's name, with the warehouse titles when any are set. */
export function withTitle(name: string, title: string | null | undefined) {
  const job = title?.trim();
  return job ? `${name} · ${job}` : name;
}

function namesFromTitles(raw: unknown): string[] {
  const rows = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const names: string[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const item = row as { name?: string | null; staff_titles?: unknown };
    const nested = item.staff_titles;
    if (nested) {
      names.push(...namesFromTitles(nested));
      continue;
    }
    const name = item.name?.trim();
    if (name) names.push(name);
  }
  return names;
}

/** Titles on an embedded profile_titles or staff_titles row, A to Z. */
export function titleNames(raw: unknown) {
  return [...new Set(namesFromTitles(raw))].sort((a, b) =>
    a.localeCompare(b, "en", { sensitivity: "base" }),
  );
}

/** The titles as one label, or null when there are none. */
export function titleFrom(raw: unknown) {
  const names = titleNames(raw);
  return names.length ? names.join(", ") : null;
}

/** True when that title is one of the names in a joined title label. */
export function hasTitle(title: string | null | undefined, name: string) {
  const want = name.trim().toLocaleLowerCase("en");
  if (!want) return false;
  return (title ?? "")
    .split(",")
    .some((part) => part.trim().toLocaleLowerCase("en") === want);
}
