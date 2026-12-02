/** A person's name, with the warehouse title when one is set. */
export function withTitle(name: string, title: string | null | undefined) {
  const job = title?.trim();
  return job ? `${name} · ${job}` : name;
}

/** The name on an embedded staff_titles row. */
export function titleFrom(raw: unknown) {
  const row = (Array.isArray(raw) ? raw[0] : raw) as { name?: string | null } | null;
  return row?.name?.trim() || null;
}
