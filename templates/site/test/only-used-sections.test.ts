import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { keepUsedIcons, SECTION_FILES, sourceFiles, usedIcons, usesSection } from "../scripts/only-used-styles";
import { sectionComponents } from "../src/sections/components";

const src = (path: string) => readFileSync(fileURLToPath(new URL(`../src/${path}`, import.meta.url)), "utf8");
const iconSource = src("components/Icon.tsx");
const tableNames = [...iconSource.matchAll(/^ {2}"?([a-z-]+)"?: \[/gm)].map((m) => m[1]!);

describe("sections a site doesn't use are left out of its build", () => {
  it("every section type has its file in the table, and every section file is in it", () => {
    expect(new Set(Object.values(SECTION_FILES))).toEqual(new Set(Object.keys(sectionComponents)));
    const files = readdirSync(fileURLToPath(new URL("../src/sections/", import.meta.url))).filter((f) => f.endsWith(".tsx")).map((f) => f.replace(/\.tsx$/, ""));
    const drawn = src("sections/components.ts");
    for (const name of Object.keys(SECTION_FILES)) expect(files, name).toContain(name);
    // Section files are imported only by sections/components.ts (a stub exports just the component).
    for (const name of Object.keys(SECTION_FILES)) {
      expect(drawn).toContain(`import { ${name} } from "./${name}";`);
      for (const code of sourceFiles()) if (code !== drawn) expect(code).not.toMatch(new RegExp(`from "\\.{1,2}/(sections/)?${name}"`));
    }
  });

  it("finds a section type in site.json, and not a form field of the same word", () => {
    expect(usesSection('{"type": "menu"}', "menu")).toBe(true);
    expect(usesSection('{"type":"faq"}', "menu")).toBe(false);
  });
});

describe("only the icons a site draws", () => {
  it("keeps every icon the code names literally or as a fallback", () => {
    const literal = new Set(sourceFiles().flatMap((code) => [...code.matchAll(/<Icon\s+name=("[^"]*"|\{[^}]*\})/g)].map((m) => /"([a-z-]+)"/.exec(m[1]!)?.[1] ?? m[1]!)));
    const kept = usedIcons("{}", sourceFiles());
    expect(literal.size).toBeGreaterThan(0);
    for (const name of literal) expect(kept, name).toContain(name);
    // Every <Icon name=…> is a literal or `x ?? "literal"`, so nothing the code draws can be missed.
    for (const code of sourceFiles()) {
      for (const m of code.matchAll(/<Icon\s+name=("[^"]*"|\{[^}]*\})/g)) expect(m[1], m[1]).toMatch(/^("[a-z-]+"|\{[\w.]+\s*\?\?\s*"[a-z-]+"\})$/);
    }
    for (const name of kept) expect(tableNames, name).toContain(name);
  });

  it("keeps the site's own icons and drops the rest of the table", () => {
    const used = usedIcons('{"icon": "coffee", "icon":"wifi"}', sourceFiles());
    const out = keepUsedIcons(iconSource, used);
    const left = [...out.matchAll(/^ {2}"?([a-z-]+)"?: \[/gm)].map((m) => m[1]!);
    expect(new Set(left)).toEqual(new Set(tableNames.filter((n) => used.has(n))));
    expect(left).toEqual(expect.arrayContaining(["coffee", "wifi", "check", "phone", "map", "message"]));
    expect(out).toContain("export function Icon(");
  });
});
