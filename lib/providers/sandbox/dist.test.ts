import { describe, expect, it } from "vitest";
import { MAX_FILE_BYTES } from "@/lib/publish/scan";
import { checkedListing, distFromArchive, mapLimit, MAX_BUILT_FILES, TooManyFiles } from "./dist";

describe("built files from an archive", () => {
  it("keeps only files under dist/, relative to it; more files than a site may publish fail (never a silent cut)", () => {
    const d = (path: string) => ({ path, data: Buffer.from(path) });
    expect(distFromArchive([d("dist/index.html"), d("src/site.json"), d("dist/"), d("distx/a"), d("dist/am/index.html")])).toEqual([
      { path: "index.html", data: Buffer.from("dist/index.html") },
      { path: "am/index.html", data: Buffer.from("dist/am/index.html") },
    ]);
    expect(distFromArchive(Array.from({ length: MAX_BUILT_FILES }, (_, i) => d(`dist/${i}.html`)))).toHaveLength(MAX_BUILT_FILES);
    expect(() => distFromArchive(Array.from({ length: MAX_BUILT_FILES + 1 }, (_, i) => d(`dist/${i}.html`)))).toThrow(TooManyFiles);
  });

  it("checks the fallback's listing before reading anything", () => {
    expect(checkedListing("10 dist/index.html\n5 dist/a b.js\nnoise\n")).toEqual(["dist/index.html", "dist/a b.js"]);
    expect(() => checkedListing(Array.from({ length: MAX_BUILT_FILES + 1 }, (_, i) => `1 dist/${i}.html`).join("\n"))).toThrow(TooManyFiles);
    expect(() => checkedListing(`${MAX_FILE_BYTES + 1} dist/huge.js`)).toThrow("site_too_large");
    expect(() => checkedListing(Array.from({ length: 13 }, (_, i) => `${MAX_FILE_BYTES} dist/${i}.webp`).join("\n"))).toThrow("site_too_large");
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
