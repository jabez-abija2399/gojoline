import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { placeholderRanges } from "../src/lib/placeholder-marks";

describe("placeholder marks (builder preview)", () => {
  it("finds each [placeholder], as the publish check does", () => {
    expect(placeholderRanges("Call [your number] or [ስልክዎ] now")).toEqual([[5, 18], [22, 28]]);
    expect(placeholderRanges("No [x] marks, nor [a\nb]")).toEqual([]);
  });

  it("loads only in the dev-server preview, never in a published build", () => {
    const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
    const dev = main.slice(main.indexOf("} else if (import.meta.env.DEV) {"));
    expect(main.match(/placeholder-marks/g)).toHaveLength(1);
    expect(dev).toContain('import("./lib/placeholder-marks")');
  });
});
