// CI check after a build: every script a page loads or preloads is in dist/assets, and every
// section that has its own script (sections only other pages than the home page show) is
// preloaded by a page that shows it. Run from templates/site: node scripts/check-page-scripts.mjs
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const dist = join(process.cwd(), "dist");
const sectionFiles = Object.keys(
  // The section files (src/sections/files.ts), read as text so this runs without a TypeScript loader.
  Object.fromEntries([...readFileSync(join(process.cwd(), "src", "sections", "files.ts"), "utf8").matchAll(/\b([A-Z][A-Za-z]+): "[a-z]+"/g)].map((m) => [m[1], true])),
);
const problems = [];
const preloaded = new Set();
for (const file of readdirSync(dist, { recursive: true, encoding: "utf8" })) {
  if (!file.endsWith(".html") || !statSync(join(dist, file)).isFile()) continue;
  const html = readFileSync(join(dist, file), "utf8");
  for (const m of html.matchAll(/<(?:script[^>]*\ssrc|link rel="modulepreload"[^>]*\shref)="[^"]*?(assets\/[^"]+\.js)"/g)) {
    if (!existsSync(join(dist, m[1]))) problems.push(`${file} loads ${m[1]}, which isn't in the build`);
    preloaded.add(m[1]);
  }
}
const assets = existsSync(join(dist, "assets")) ? readdirSync(join(dist, "assets")) : [];
for (const f of assets) {
  const section = /^([A-Z][A-Za-z]+)-[\w-]{8}\.js$/.exec(f)?.[1];
  if (section && sectionFiles.includes(section) && !preloaded.has(`assets/${f}`)) problems.push(`no page preloads the section script assets/${f}`);
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`Page scripts OK (${preloaded.size} scripts loaded or preloaded).`);
