// Each custom section's own script (dist/assets/custom-<id>-<hash>.js) must stay small: it loads
// on a slow phone with the page. Keep the limit equal to MAX_CUSTOM_CHUNK_GZIP in custom-check.ts.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const MAX_GZIP = 6_000;
const assets = join(process.cwd(), "dist", "assets");
const problems = [];
if (existsSync(assets)) {
  for (const file of readdirSync(assets)) {
    const m = /^custom-([a-z0-9-]+)-[\w-]+\.js$/.exec(file);
    if (!m) continue;
    const size = gzipSync(readFileSync(join(assets, file)), { level: 9 }).length;
    if (size > MAX_GZIP) problems.push(`src/custom/${m[1]}.tsx: its built code is ${size} bytes gzip; the limit is ${MAX_GZIP}. Make the section simpler.`);
  }
}
if (problems.length) {
  for (const p of problems) console.error(p);
  process.exit(1);
}
