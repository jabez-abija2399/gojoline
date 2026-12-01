// Validates src/site.json against the schema and checks theme contrast.
// Output is written for the AI agent: one problem per line, with the path to fix.
import { existsSync, readFileSync } from "node:fs";
import { siteSchema, themeWarnings } from "../src/lib/schema.ts";
import { priceConflicts } from "../src/lib/items.ts";
import type { Site } from "../src/lib/types.ts";

// A path may be given to check another file (a preset); the default is the site itself.
const raw = readFileSync(process.argv[2] ?? new URL("../src/site.json", import.meta.url), "utf8");
let site: unknown;
try {
  site = JSON.parse(raw);
} catch (error) {
  const msg = error instanceof Error ? error.message : String(error);
  const pos = Number(/position (\d+)/.exec(msg)?.[1]);
  const where = Number.isFinite(pos) ? ` (line ${raw.slice(0, pos).split("\n").length})` : "";
  console.error(`src/site.json is not valid JSON${where}: ${msg}`);
  process.exit(1);
}

const result = siteSchema.safeParse(site);
const problems: string[] = [];
if (!result.success) {
  for (const issue of result.error.issues) problems.push(`site.${issue.path.join(".")}: ${issue.message}`);
} else {
  problems.push(...themeWarnings(result.data.theme));
  // Sample photos must be ones the library has (TEMPLATE.md lists them).
  const library = JSON.parse(readFileSync(new URL("../stock.json", import.meta.url), "utf8")) as Record<string, unknown>;
  const seen = new Set<string>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== "object") return;
    const src = (v as { src?: unknown }).src;
    if (typeof src === "string" && src.startsWith("/stock/") && !seen.has(src)) {
      seen.add(src);
      const name = /^\/stock\/([a-z0-9-]+)\.webp$/.exec(src)?.[1];
      if (!name || !(name in library)) problems.push(`"${src}" is not a photo in the library. Use a name from the "Sample photos" list in TEMPLATE.md, or a drawing (art).`);
    }
    Object.values(v).forEach(walk);
  };
  walk(result.data);
  // A site that takes orders charges each item one price (the menu's): it must not show two.
  if (result.data.ordering?.enabled) {
    for (const c of priceConflicts(result.data as Site)) {
      problems.push(`Item "${c.key}" shows different prices (${c.prices.map((p) => `${p.amountMinor / 100} ${p.currency}`).join(" and ")}). Orders are charged one price: give it the same price everywhere, or give one of them its own "id".`);
    }
  }
  const customIds = result.data.pages.flatMap((p) => p.sections.flatMap((s) => (s.type === "custom" ? [s.id] : [])));
  // TypeScript's parser loads only for a site with special sections (most builds never pay for it).
  if (customIds.length) problems.push(...(await customProblems(customIds)));
}

/** Custom sections: their code exists and passes the same check as on Gojoline's server, run on the very file this build compiles. */
async function customProblems(ids: string[]): Promise<string[]> {
  const { checkCustomSource, formatProblems } = await import("./custom-check.ts");
  const out: string[] = [];
  for (const id of ids) {
    const path = new URL(`../src/custom/${id}.tsx`, import.meta.url);
    if (!existsSync(path)) out.push(`custom section "${id}": its code src/custom/${id}.tsx is missing`);
    else out.push(...formatProblems(`src/custom/${id}.tsx`, checkCustomSource(readFileSync(path, "utf8"))));
  }
  return out;
}

if (problems.length) {
  console.error(`src/site.json has ${problems.length} problem(s):`);
  for (const p of problems) console.error(`- ${p}`);
  process.exit(1);
}
console.log("src/site.json is valid.");
