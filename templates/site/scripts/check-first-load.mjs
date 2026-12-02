// CI check after a build: first-load JavaScript (first-load.json, scripts/prerender.mjs) per kind of
// page against the 100 KB budget, with a warning from 98 KB so shrinking room shows before it fails.
// Run from templates/site: node scripts/check-first-load.mjs [label]
import { readFileSync } from "node:fs";

export const BUDGET = 102_400;
export const WARN = 100_352;

const label = process.argv[2] ? `${process.argv[2]}: ` : "";
const first = JSON.parse(readFileSync("first-load.json", "utf8"));
console.log(`${label}${JSON.stringify(first)}`);
let over = false;
for (const kind of ["main", "order", "booking"]) {
  const bytes = first[kind];
  if (bytes === undefined) continue;
  const where = kind === "main" && first.mainPage ? ` (${first.mainPage})` : "";
  if (!(bytes <= BUDGET)) {
    console.error(`${label}${kind} first load ${bytes} B${where} is over ${BUDGET} B`);
    over = true;
  } else if (bytes > WARN) {
    console.log(`::warning::${label}${kind} first load ${bytes} B${where}: ${BUDGET - bytes} B left of the ${BUDGET} B budget`);
  }
}
process.exit(over ? 1 : 0);
