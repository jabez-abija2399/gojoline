import { CUSTOM_ID } from "@/templates/site/src/sections/registry";

/**
 * Before a saved version is restored or published: its special sections' code must pass today's
 * checker (an old version was checked by an older one), and the owner must still be in the
 * pilot. Empty when the version has no special section.
 */
export async function customCodeProblems(files: Record<string, string>, allowed: boolean): Promise<string[]> {
  let ids: string[] = [];
  try {
    const site = JSON.parse(files["src/site.json"] ?? "{}") as { pages?: { sections?: { type?: unknown; id?: unknown }[] }[] };
    ids = (site.pages ?? []).flatMap((p) => (p.sections ?? []).flatMap((s) => (s.type === "custom" ? [typeof s.id === "string" ? s.id : ""] : [])));
  } catch {
    return [];
  }
  if (ids.length === 0) return [];
  if (!allowed) return ["This site has a special section, and special sections are a pilot this account isn't part of."];
  const { checkCustomSource, formatProblems } = await import("@/templates/site/scripts/custom-check");
  return ids.flatMap((id) => {
    if (!CUSTOM_ID.test(id)) return [`custom section "${id}": bad id`];
    const code = files[`src/custom/${id}.tsx`];
    return code === undefined ? [`custom section "${id}": its code is missing`] : formatProblems(`src/custom/${id}.tsx`, checkCustomSource(code));
  });
}

/**
 * The files with every special section replaced by its stored standard fallback (or left out when
 * it has none) and its code removed: what an edit or a preview works on when the code may not run
 * (the owner left the pilot, or the code fails today's checks).
 */
export function withoutCustomCode(files: Record<string, string>): Record<string, string> {
  const out = Object.fromEntries(Object.entries(files).filter(([p]) => !/^src\/custom\//.test(p)));
  try {
    const site = JSON.parse(files["src/site.json"] ?? "{}") as { pages?: { sections?: { type?: unknown; fallback?: unknown }[] }[] };
    for (const page of site.pages ?? []) {
      page.sections = (page.sections ?? []).flatMap((s) => (s.type !== "custom" ? [s] : s.fallback && typeof s.fallback === "object" ? [s.fallback as { type?: unknown }] : []));
    }
    out["src/site.json"] = JSON.stringify(site, null, 2);
  } catch {
    // An unreadable site.json has no special section to remove.
  }
  return out;
}

/** The files an edit may build: as saved, or without their special sections' code when it may not run. */
export async function filesForEdit(files: Record<string, string>, allowed: boolean): Promise<Record<string, string>> {
  return (await customCodeProblems(files, allowed)).length ? withoutCustomCode(files) : files;
}
