// Validates src/site.json against the schema and checks theme contrast.
// Output is written for the AI agent: one problem per line, with the path to fix.
import { existsSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { siteSchema, themeWarnings } from "../src/lib/schema.ts";
import { checkCustomProgram, checkCustomSource, formatProblems } from "./custom-check.ts";

// A path may be given to check another file (a preset); the default is the site itself.
const raw = readFileSync(process.argv[2] ?? new URL("../src/site.json", import.meta.url), "utf8");
let site: unknown;
try {
  site = JSON.parse(raw);
} catch (error) {
  const msg = error instanceof Error ? error.message : String(error);
  const pos = Number(/position (\d+)/.exec(msg)?.[1]);
  const where = Number.isFinite(pos) ? ` (line ${raw.slice(0, pos).split("\n").length})` : "";
  console.error(`src/site.json is not valid JSON${where}: ${msg}`);
  process.exit(1);
}

const result = siteSchema.safeParse(site);
const problems: string[] = [];
if (!result.success) {
  for (const issue of result.error.issues) problems.push(`site.${issue.path.join(".")}: ${issue.message}`);
} else {
  problems.push(...themeWarnings(result.data.theme));
  // Sample photos must be ones the library has (TEMPLATE.md lists them).
  const library = JSON.parse(readFileSync(new URL("../stock.json", import.meta.url), "utf8")) as Record<string, unknown>;
  const seen = new Set<string>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== "object") return;
    const src = (v as { src?: unknown }).src;
    if (typeof src === "string" && src.startsWith("/stock/") && !seen.has(src)) {
      seen.add(src);
      const name = /^\/stock\/([a-z0-9-]+)\.webp$/.exec(src)?.[1];
      if (!name || !(name in library)) problems.push(`"${src}" is not a photo in the library. Use a name from the "Sample photos" list in TEMPLATE.md, or a drawing (art).`);
    }
    Object.values(v).forEach(walk);
  };
  walk(result.data);
  problems.push(...customProblems(result.data.pages.flatMap((p) => p.sections.flatMap((s) => (s.type === "custom" ? [s.id] : [])))));
}

/** Custom sections: their code exists and passes the same checks as on Gojoline's server, plus the typed ones. */
function customProblems(ids: string[]): string[] {
  const out: string[] = [];
  const files: string[] = [];
  for (const id of ids) {
    const path = new URL(`../src/custom/${id}.tsx`, import.meta.url);
    if (!existsSync(path)) {
      out.push(`custom section "${id}": its code src/custom/${id}.tsx is missing`);
      continue;
    }
    out.push(...formatProblems(`src/custom/${id}.tsx`, checkCustomSource(readFileSync(path, "utf8"))));
    files.push(fileURLToPath(path));
  }
  if (out.length || files.length === 0) return out;
  const configPath = fileURLToPath(new URL("../tsconfig.json", import.meta.url));
  const config = ts.parseJsonConfigFileContent(ts.readConfigFile(configPath, ts.sys.readFile).config, ts.sys, dirname(configPath));
  for (const [file, list] of checkCustomProgram(files, config.options)) out.push(...formatProblems(`src/custom/${file.split("/").pop()}`, list));
  return out;
}

if (problems.length) {
  console.error(`src/site.json has ${problems.length} problem(s):`);
  for (const p of problems) console.error(`- ${p}`);
  process.exit(1);
}
console.log("src/site.json is valid.");
