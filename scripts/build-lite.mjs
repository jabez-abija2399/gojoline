// Builds the script-light home page's script (lib/landing/lite/client/home.ts) into
// public/landing/home.js. Runs before `next build` and `next dev` (package.json pre-scripts).
import { build } from "esbuild";
import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const outfile = `${root}public/landing/home.js`;

export const liteBuildOptions = {
  absWorkingDir: root,
  entryPoints: ["lib/landing/lite/client/home.ts"],
  bundle: true,
  minify: true,
  format: "iife",
  // The same browsers as the React pages' bundles (Next.js 16's default browserslist).
  target: ["chrome111", "edge111", "firefox111", "safari16.4"],
  // The shared modules read NODE_ENV (cookie names), as the React pages' bundles do.
  define: { "process.env.NODE_ENV": JSON.stringify(process.argv.includes("--dev") ? "development" : "production") },
  legalComments: "none",
  logLevel: "warning",
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await build({ ...liteBuildOptions, outfile });
  const code = readFileSync(outfile);
  console.log(`landing/home.js: ${(code.length / 1024).toFixed(1)} KB, ${(gzipSync(code).length / 1024).toFixed(1)} KB gzip`);
}
