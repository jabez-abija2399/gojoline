import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { keepUsedScenes } from "../scripts/only-used-styles";

const art = readFileSync(new URL("../src/components/Art.tsx", import.meta.url), "utf8");

describe("keepUsedScenes", () => {
  it("keeps only the drawings a site names, and everything else in the file", () => {
    const out = keepUsedScenes(art, new Set(["coffee", "mountains"]));
    expect(out).toContain("  coffee: (");
    expect(out).toContain("  mountains: (");
    expect(out).not.toContain("  hotel: (");
    expect(out).not.toContain("  church: (");
    expect(out).toContain("const abstracts = [");
    expect(out).toContain("export function Art(");
    // Every drawing entry that starts also ends.
    expect(out.match(/^ {2}[a-z]+: \($/gm)?.length).toBe(out.slice(out.indexOf("const scenes"), out.indexOf("const abstracts")).match(/^ {2}\),$/gm)?.length);
  });

  it("with no drawings named, the table is empty but valid", () => {
    const out = keepUsedScenes(art, new Set());
    const table = out.slice(out.indexOf("const scenes"), out.indexOf("const abstracts"));
    expect(table).not.toMatch(/^ {2}[a-z]+: \($/m);
    expect(table).toContain("};");
  });
});
