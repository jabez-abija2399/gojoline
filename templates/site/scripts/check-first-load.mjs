// CI check after a build: first-load JavaScript per kind of page (first-load.json, scripts/prerender.mjs)
// and the page script itself (dist/assets/index-*.js) against the budget, with a warning 4 KB
// before it so shrinking room shows before it fails.
// Run from templates/site: node scripts/check-first-load.mjs [label]
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

/**
 * Budgets in bytes, gzip. Preact (scripts/renderer.ts, decision 2026-12-02): 50 KB; the heaviest
 * page CI builds loads 42.0 KB. A build with GOJO_SITE_RENDERER=react (the rollback) keeps React's
 * 100 KB.
 */
export const BUDGETS = { preact: { budget: 51_200, warn: 47_104 }, react: { budget: 102_400, warn: 100_352 } };

/**
 * The budget for the renderer a build used: first-load.json's `renderer` (written by the prerender
 * from the build itself, so a build that fell back to React is held to React's budget), else
 * GOJO_SITE_RENDERER.
 */
export const budgetFor = (first = {}, env = process.env) => BUDGETS[(first.renderer ?? env.GOJO_SITE_RENDERER) === "react" ? "react" : "preact"];

/** Problems and warnings for a build's first-load sizes and page script size. */
export function firstLoadReport(first, indexBytes, label = "", { budget, warn } = budgetFor(first)) {
  const problems = [];
  const warnings = [];
  const sizes = [...["main", "order", "booking"].filter((k) => first[k] !== undefined).map((k) => [k, first[k]]), ["page script", indexBytes]];
  for (const [kind, bytes] of sizes) {
    const where = kind === "main" && first.mainPage ? ` (${first.mainPage})` : "";
    const what = kind === "page script" ? "page script (index-*.js)" : `${kind} first load`;
    if (!(bytes <= budget)) problems.push(`${label}${what} ${bytes} B${where} is over ${budget} B`);
    else if (bytes > warn) warnings.push(`${label}${what} ${bytes} B${where}: ${budget - bytes} B left of the ${budget} B budget`);
  }
  return { problems, warnings };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const label = process.argv[2] ? `${process.argv[2]}: ` : "";
  const first = JSON.parse(readFileSync("first-load.json", "utf8"));
  const assets = existsSync("dist/assets") ? readdirSync("dist/assets").filter((f) => /^index-.*\.js$/.test(f)) : [];
  const index = assets.reduce((n, f) => n + gzipSync(readFileSync(`dist/assets/${f}`), { level: 9 }).length, 0);
  console.log(`${label}${JSON.stringify({ ...first, index })}`);
  const { problems, warnings } = firstLoadReport(first, index, label);
  for (const w of warnings) console.log(`::warning::${w}`);
  for (const p of problems) console.error(p);
  process.exit(problems.length ? 1 : 0);
}
