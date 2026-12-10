// Runs only the tests a change needs: the files changed since the branch left main, committed or
// not, including new files.
//   node scripts/changed-tests.mjs           unit tests (app and site template), then e2e specs
//   node scripts/changed-tests.mjs --unit    unit tests only     (npm run test:changed)
//   node scripts/changed-tests.mjs --e2e     e2e specs only      (npm run e2e:changed)
//   add --list to print what would run without running it; --base <ref> to compare with another ref.
// CI still runs everything (.github/workflows): main deploys to production.
import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { specsFor } from "./changed-tests-map.mjs";

const args = process.argv.slice(2);
const only = args.includes("--unit") ? "unit" : args.includes("--e2e") ? "e2e" : "both";
const list = args.includes("--list");
const git = (...a) => execFileSync("git", a, { encoding: "utf8" }).trim();
const ref = args.includes("--base") ? args[args.indexOf("--base") + 1] : (() => {
  try {
    git("rev-parse", "--verify", "-q", "origin/main");
    return "origin/main";
  } catch {
    return "main";
  }
})();
const base = git("merge-base", "HEAD", ref);
const changed = [...new Set([...git("diff", "--name-only", base).split("\n"), ...git("ls-files", "--others", "--exclude-standard").split("\n")].filter(Boolean))];

console.log(`Changed since ${ref} (${base.slice(0, 8)}): ${changed.length} file(s)`);
if (!changed.length) {
  console.log("Nothing changed: no tests to run.");
  process.exit(0);
}

const run = (cmd, a, cwd) => {
  console.log(`\n$ ${cwd ? `(cd ${cwd}) ` : ""}${cmd} ${a.join(" ")}`);
  if (list) return 0;
  return spawnSync(cmd, a, { stdio: "inherit", cwd }).status ?? 1;
};

// Every group runs even after one fails, so one run shows every failure.
let failed = 0;
if (only !== "e2e") {
  // Vitest's --changed runs the tests that import a changed file (directly or not), and every test
  // when a config or package.json changed. The site template has its own Vitest setup.
  failed = run("npx", ["vitest", "run", "--changed", base, "--passWithNoTests"]) || failed;
  if (changed.some((p) => p.startsWith("templates/site/"))) failed = run("npx", ["vitest", "run", "--changed", base, "--passWithNoTests"], "templates/site") || failed;
}
if (only !== "unit") {
  const specs = readdirSync("e2e").filter((f) => f.endsWith(".spec.ts")).map((f) => f.replace(/\.spec\.ts$/, ""));
  // Helpers in e2e/ (helpers.ts, published-site.ts): the specs that import them.
  const imports = {};
  for (const s of specs) {
    const src = readFileSync(`e2e/${s}.spec.ts`, "utf8");
    for (const m of src.matchAll(/from "\.\/([^"]+)"/g)) (imports[`e2e/${m[1].replace(/\.ts$/, "")}.ts`] ??= []).push(s);
  }
  const pick = specsFor(changed, specs, imports);
  if (pick === "all") {
    console.log("\nA change that can touch every page (config, layout, database, shared code): every spec runs.");
    failed = run("npx", ["playwright", "test", "--trace", "off"]) || failed;
  } else if (!pick.length) {
    console.log("\nNo end-to-end spec covers these files.");
  } else {
    failed = run("npx", ["playwright", "test", "--trace", "off", ...pick.map((s) => `e2e/${s}.spec.ts`)]) || failed;
  }
}
process.exit(failed);
