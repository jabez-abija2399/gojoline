// Special sections load before the page becomes interactive, on slow, expensive phones. Each one's
// own script (dist/assets/custom-<id>-<hash>.js) has a cap, and every prerendered page's page
// script plus the special sections it shows must stay within the page budget.
// Run with --experimental-strip-types (it reads the limits from custom-rules.ts).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { MAX_CUSTOM_CHUNK_GZIP, MAX_PAGE_JS_GZIP, MAX_PAGE_JS_GZIP_REACT } from "./custom-rules.ts";
import { siteRenderer } from "./renderer.ts";

/** Problems with a build's special-section scripts, one line each for the AI to fix. */
export function budgetProblems(dist, limits = { chunk: MAX_CUSTOM_CHUNK_GZIP, page: MAX_PAGE_JS_GZIP }) {
  const assets = join(dist, "assets");
  if (!existsSync(assets)) return [];
  const problems = [];
  const sizes = new Map();
  const gz = (file) => {
    if (!sizes.has(file)) sizes.set(file, gzipSync(readFileSync(join(assets, file)), { level: 9 }).length);
    return sizes.get(file);
  };
  const files = readdirSync(assets);
  const custom = files.filter((f) => /^custom-[a-z0-9-]+-[\w-]{8}\.js$/.test(f));
  for (const file of custom) {
    const size = gz(file);
    const id = file.slice("custom-".length, -".js".length - 9);
    if (size > limits.chunk) problems.push(`src/custom/${id}.tsx: its built code is ${size} bytes gzip; the limit is ${limits.chunk}. Make the section simpler.`);
  }
  if (custom.length === 0) return problems;
  // Every prerendered page that shows a special section: its page script, what else it preloads,
  // and the special sections' scripts. Pages without one keep the template's own budgets (the order
  // tracking page preloads its own chunks and is measured with the template).
  for (const rel of readdirSync(dist, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith("index.html"))) {
    const html = readFileSync(join(dist, rel), "utf8");
    const scripts = [...html.matchAll(/<(?:script type="module" crossorigin src|link rel="modulepreload" crossorigin href)="[^"]*\/assets\/([\w.-]+\.js)"/g)].map((m) => m[1]);
    if (!scripts.some((f) => custom.includes(f))) continue;
    const total = [...new Set(scripts)].filter((f) => files.includes(f)).reduce((n, f) => n + gz(f), 0);
    if (total > limits.page) problems.push(`/${rel.replace(/index\.html$/, "")}: its scripts are ${total} bytes gzip with its special sections; the limit is ${limits.page}. Make the special sections smaller, or use fewer on this page.`);
  }
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // The page budget of the renderer this build used (React's when it is the rollback).
  const page = siteRenderer() === "react" ? MAX_PAGE_JS_GZIP_REACT : MAX_PAGE_JS_GZIP;
  const problems = budgetProblems(join(process.cwd(), "dist"), { chunk: MAX_CUSTOM_CHUNK_GZIP, page });
  for (const p of problems) console.error(p);
  if (problems.length) process.exit(1);
}
