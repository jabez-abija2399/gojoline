import { describe, expect, it } from "vitest";
import { distFromArchive, mapLimit, MAX_BUILT_FILES } from "./dist";

describe("built files from an archive", () => {
  it("keeps only files under dist/, relative to it, and at most the publish cap", () => {
    const d = (path: string) => ({ path, data: Buffer.from(path) });
    expect(distFromArchive([d("dist/index.html"), d("src/site.json"), d("dist/"), d("distx/a"), d("dist/am/index.html")])).toEqual([
      { path: "index.html", data: Buffer.from("dist/index.html") },
      { path: "am/index.html", data: Buffer.from("dist/am/index.html") },
    ]);
    expect(distFromArchive(Array.from({ length: MAX_BUILT_FILES + 20 }, (_, i) => d(`dist/${i}.html`)))).toHaveLength(MAX_BUILT_FILES);
  });

  it("refuses a repeated path (never two files for one name)", () => {
    const d = (path: string, s: string) => ({ path, data: Buffer.from(s) });
    expect(() => distFromArchive([d("dist/a.js", "one"), d("dist/a.js", "two")])).toThrow(/repeated/);
  });

  it("runs a few reads at a time and keeps their order", async () => {
    let running = 0;
    let most = 0;
    const out = await mapLimit([5, 1, 4, 2, 3], 2, async (n) => {
      running++;
      most = Math.max(most, running);
      await new Promise((r) => setTimeout(r, n));
      running--;
      return n * 10;
    });
    expect(out).toEqual([50, 10, 40, 20, 30]);
    expect(most).toBe(2);
    expect(await mapLimit([], 4, async (n: number) => n)).toEqual([]);
  });
});
