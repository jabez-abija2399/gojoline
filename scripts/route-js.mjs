#!/usr/bin/env node
// First-load JavaScript of an App Router page, from the last `next build`: the root chunks every
// page loads plus the page's entry chunks (every segment in its client reference manifest: layouts,
// page, error and not-found), each gzipped at zlib's default level (what `next start` serves) and
// summed. Not counted: chunks of `next/dynamic` parts. Those that render on the server load during
// hydration too, so e2e/builder-js.spec.ts measures the builder in a browser as well.
//   node scripts/route-js.mjs "/[lang]/build/[id]/page" [budgetBytes]
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { gzipSync } from "node:zlib";

const route = process.argv[2] ?? "/[lang]/build/[id]/page";
const budget = Number(process.argv[3] ?? 0);
const dir = fileURLToPath(new URL("../.next", import.meta.url));
const fail = (message) => {
  console.error(message);
  process.exit(2);
};

const manifestFile = join(dir, "server", "app", `${route}_client-reference-manifest.js`);
if (!existsSync(manifestFile)) {
  const folder = join(dir, "server", "app", route.split("/").slice(0, -1).join("/"));
  const here = existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith("_client-reference-manifest.js")) : [];
  fail(`No client manifest for ${route} (run npm run build first). Found there: ${here.join(", ") || "nothing"}.`);
}
const sandbox = {};
sandbox.globalThis = sandbox;
vm.runInNewContext(readFileSync(manifestFile, "utf8"), sandbox);
const manifest = sandbox.__RSC_MANIFEST?.[route];
if (!manifest) fail(`No entry for ${route} in its manifest. Keys: ${Object.keys(sandbox.__RSC_MANIFEST ?? {}).join(", ")}.`);
const build = JSON.parse(readFileSync(join(dir, "build-manifest.json"), "utf8"));
if (!build.rootMainFiles?.length) fail("build-manifest.json lists no root chunks: the build layout changed.");

const files = new Set(build.rootMainFiles);
for (const list of Object.values(manifest.entryJSFiles ?? {})) for (const f of list) files.add(f);
const rows = [];
for (const f of files) {
  if (!f.endsWith(".js")) continue;
  const path = join(dir, f.replace(/^\/?_next\//, ""));
  // A listed chunk that isn't there means the paths are read wrong: never pass with less measured.
  if (!existsSync(path)) fail(`Listed chunk missing: ${f} (looked at ${path}).`);
  rows.push([gzipSync(readFileSync(path)).length, f]);
}
if (rows.length === 0) fail(`No JavaScript found for ${route}.`);
rows.sort((a, b) => b[0] - a[0]);
const total = rows.reduce((s, [n]) => s + n, 0);
for (const [size, f] of rows.slice(0, 10)) console.log(`${String(size).padStart(8)}  ${f}`);
const kib = (n) => `${(n / 1024).toFixed(1)} KiB`;
console.log(`${route}: ${rows.length} chunks, ${total} B gzip (${kib(total)})${budget ? ` of ${budget} B (${kib(budget)})` : ""}`);
if (budget && total > budget) {
  console.error(`Over budget by ${total - budget} B: load something on demand before adding to this page.`);
  process.exit(1);
}
if (budget && total > budget * 0.95) console.warn(`Warning: within 5% of the budget (${budget - total} B left).`);
