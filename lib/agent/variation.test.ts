import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { userTurn } from "./prompt";
import { COLOUR_LEANS, ROW_CHOICES, SIGNATURES, lookVariation, variationBlock } from "./variation";

describe("a new site's look variation", () => {
  it("is the same for one project every time", () => {
    const id = "6f1c2f9e-4b1a-4c55-9a0e-1d2b3c4d5e6f";
    expect(lookVariation(id)).toEqual(lookVariation(id));
    expect(variationBlock(id)).toBe(variationBlock(id));
  });

  it("spreads projects over every choice, so two sites of a kind rarely match", () => {
    const ids = Array.from({ length: 600 }, () => randomUUID());
    const all = ids.map(lookVariation);
    const count = <T extends string>(key: keyof ReturnType<typeof lookVariation>, value: T) => all.filter((v) => v[key] === value).length;
    for (const s of SIGNATURES) expect(count("signature", s)).toBeGreaterThan(120);
    for (const c of COLOUR_LEANS) expect(count("colours", c)).toBeGreaterThan(90);
    for (const r of ROW_CHOICES) expect(count("rowChoice", r)).toBeGreaterThan(220);
    // 24 combinations: two new sites share all three only now and then.
    const combos = new Set(all.map((v) => `${v.signature}/${v.colours}/${v.rowChoice}`));
    expect(combos.size).toBe(24);
  });

  it("names the choices for the AI", () => {
    const ids = Array.from({ length: 60 }, () => randomUUID());
    const withBand = ids.find((id) => lookVariation(id).signature === "mesob")!;
    expect(variationBlock(withBand)).toMatch(/^<look_variation>[\s\S]*`theme\.signature` "mesob"[\s\S]*<\/look_variation>\n\n$/);
    const without = ids.find((id) => lookVariation(id).signature === "none")!;
    expect(variationBlock(without)).toContain("no `theme.signature`");
  });

  it("goes with a new site's first message only; an edit keeps the look it has", () => {
    const block = variationBlock("p1");
    expect(userTurn("A café in Bole", null, [], ["en"], "{}", "", block)).toContain(block);
    expect(userTurn("Change the phone", '{"name":{"en":"Selam"}}', [], ["en"], undefined, "", block)).not.toContain("<look_variation>");
  });
});
