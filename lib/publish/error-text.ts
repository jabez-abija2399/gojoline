/** Where a refused publish found the problem, as the publish API says it (review markup only). */
export type PublishWhere = { page: string; section?: string };

const fillIn = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? "");

/** A refusal's words (builder.publishErrors), with the page and section it is about when the server said. */
export function publishErrorText(t: Record<string, string>, code: string, where?: PublishWhere): string {
  const text = t[code] ?? t.failed ?? "";
  if (!/\{(where|page|section)\}/.test(text)) return text;
  const at = where?.section ? fillIn(t.whereSection ?? "", { section: where.section, page: where.page }) : fillIn(t.wherePage ?? "", { page: where?.page ?? "/" });
  return fillIn(text, { where: at, page: where?.page ?? "/", section: where?.section ?? "" });
}

/** The API's `where`, if it is one. */
export function publishWhereOf(v: unknown): PublishWhere | undefined {
  const w = v as { page?: unknown; section?: unknown } | null;
  return w && typeof w.page === "string" ? { page: w.page, ...(typeof w.section === "string" ? { section: w.section } : {}) } : undefined;
}
