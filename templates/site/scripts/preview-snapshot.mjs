// After a successful build: copies dist/ to .gojo-preview/ for the builder's preview
// (scripts/preview-from-build.ts serves it), with the fingerprint of what it was built from.
// The copy is made beside the old one and swapped in, so a preview that loads during a build
// still gets one whole site, never half of two. Links are left out of the copy.
// Publishing and downloads build with the live site's settings (VITE_SITE_ID): those builds are
// not previews and leave the copy as it is.
import { cpSync, existsSync, lstatSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";

const DIR = ".gojo-preview";
if (!process.env.VITE_SITE_ID && existsSync("dist/index.html") && existsSync(".gojo-preview-inputs")) {
  rmSync(`${DIR}.next`, { recursive: true, force: true });
  rmSync(`${DIR}.old`, { recursive: true, force: true });
  cpSync("dist", `${DIR}.next`, { recursive: true, filter: (src) => !lstatSync(src).isSymbolicLink() });
  // Written last: the copy is whole once it is there. It carries what the build started from
  // (scripts/preview-inputs.mjs, the build's first step).
  writeFileSync(`${DIR}.next/.built`, readFileSync(".gojo-preview-inputs", "utf8"));
  if (existsSync(DIR)) renameSync(DIR, `${DIR}.old`);
  renameSync(`${DIR}.next`, DIR);
  rmSync(`${DIR}.old`, { recursive: true, force: true });
}
