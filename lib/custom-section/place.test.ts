import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findCustom, formIds, parseSite, placeSection, siteLanguages } from "./place";
import { customSystemPrompt, declaration } from "./prompt";
import { testSite } from "./testing";

const json = JSON.stringify(testSite);
const types = (j: string) => (JSON.parse(j) as typeof testSite).pages[0]!.sections.map((s) => s.type);

describe("placing a custom section", () => {
  it("goes before the page's closing sections, or at a given position", () => {
    const placed = placeSection(json, { type: "custom", id: "x-y" }, { id: "x-y", page: "/" });
    expect(placed.ok && types(placed.json)).toEqual(["hero", "custom", "form", "cta"]);
    const first = placeSection(json, { type: "custom", id: "x-y" }, { id: "x-y", page: "/", position: 0 });
    expect(first.ok && types(first.json)).toEqual(["custom", "hero", "form", "cta"]);
    const far = placeSection(json, { type: "custom", id: "x-y" }, { id: "x-y", page: "/", position: 99 });
    expect(far.ok && types(far.json)).toEqual(["hero", "form", "cta", "custom"]);
  });

  it("replaces a custom section with the same id where it is", () => {
    const once = placeSection(json, { type: "custom", id: "x-y", name: "one" }, { id: "x-y", page: "/", position: 0 });
    if (!once.ok) throw new Error(once.reason);
    const twice = placeSection(once.json, { type: "custom", id: "x-y", name: "two" }, { id: "x-y", page: "/nope" });
    expect(twice.ok && types(twice.json)).toEqual(["custom", "hero", "form", "cta"]);
    expect(twice.ok && twice.json).toContain('"two"');
    expect(findCustom(JSON.parse(twice.ok ? twice.json : "{}"), "x-y")).toEqual({ page: 0, index: 0 });
  });

  it("refuses an unknown page and a broken site.json", () => {
    expect(placeSection(json, { type: "custom", id: "x-y" }, { id: "x-y", page: "/menu" })).toMatchObject({ ok: false });
    expect(placeSection("{ nope", {}, { id: "x-y", page: "/" })).toMatchObject({ ok: false });
  });

  it("reads languages and form ids", () => {
    const site = parseSite(json);
    if (!site.ok) throw new Error(site.reason);
    expect(siteLanguages(site.site)).toEqual(["en", "am"]);
    expect(siteLanguages({ languages: ["fr"] })).toEqual(["en"]);
    expect(formIds(site.site)).toEqual(["booking"]);
  });
});

describe("custom section prompt", () => {
  it("is stable, and carries the API module and the content shapes", () => {
    const prompt = customSystemPrompt();
    expect(customSystemPrompt()).toBe(prompt);
    const text = prompt.map((b) => b.text).join("\n");
    for (const part of ["export function useRemembered", "export type Text = ", "export interface Image", "export interface Link", "export interface Price", "export type IconName"]) expect(text).toContain(part);
    expect(text).toContain("submit_custom_section");
    // Nothing that changes per request (dates, ids) in the cached part.
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("its example passes the checker the writer is held to", async () => {
    const { checkCustomSource } = await import("@/templates/site/scripts/custom-check");
    const text = customSystemPrompt().map((b) => b.text).join("\n");
    const example = /```tsx\n([^]*?)```/.exec(text)?.[1] ?? "";
    expect(example).toContain("export default function");
    expect(checkCustomSource(example)).toEqual([]);
  });

  it("picks one declaration from a source file", () => {
    const source = readFileSync("templates/site/src/lib/types.ts", "utf8");
    expect(declaration(source, "Text")).toBe("export type Text = { en?: string; am?: string };");
    expect(declaration(source, "Price")).toMatch(/^export interface Price \{[^]*\n\}$/);
    expect(declaration(source, "Nope")).toBe("");
  });
});
