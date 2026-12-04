// After a successful build: copies dist/ to .gojo-preview/ for the builder's preview
// (scripts/preview-from-build.ts serves it). The copy is made beside the old one and swapped in,
// so a preview that loads during a build still gets one whole site, never half of two.
import { cpSync, existsSync, renameSync, rmSync, writeFileSync } from "node:fs";

const DIR = ".gojo-preview";
if (existsSync("dist/index.html")) {
  rmSync(`${DIR}.next`, { recursive: true, force: true });
  rmSync(`${DIR}.old`, { recursive: true, force: true });
  cpSync("dist", `${DIR}.next`, { recursive: true });
  // Written last: its time says when this copy was finished.
  writeFileSync(`${DIR}.next/.built`, new Date().toISOString());
  if (existsSync(DIR)) renameSync(DIR, `${DIR}.old`);
  renameSync(`${DIR}.next`, DIR);
  rmSync(`${DIR}.old`, { recursive: true, force: true });
}
