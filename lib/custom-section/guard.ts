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
