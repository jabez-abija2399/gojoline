import { describe, expect, it } from "vitest";
import { render, routes } from "../src/entry-server";
import { rangeProblem, withRange } from "../src/lib/form-range";
import { uiText } from "../src/lib/i18n";

describe("number fields with a minimum and maximum", () => {
  const guests = { type: "number" as const, min: 1, max: 20 };
  it("says which limit an answer is past", () => {
    expect(rangeProblem(guests, "4")).toBeNull();
    expect(rangeProblem(guests, "0")).toBe("fieldRange");
    expect(rangeProblem(guests, "21")).toBe("fieldRange");
    expect(rangeProblem({ type: "number", min: 1 }, "0")).toBe("fieldMin");
    expect(rangeProblem({ type: "number", max: 5 }, "6")).toBe("fieldMax");
    expect(rangeProblem({ type: "number" }, "-99")).toBeNull();
    expect(rangeProblem({ type: "text", min: 1 }, "0")).toBeNull();
    // Limits are whole numbers, and so must the answer be.
    expect(rangeProblem(guests, "2.5")).toBe("fieldRange");
    expect(rangeProblem({ type: "number" }, "2.5")).toBeNull();
  });
  it("words the limits in both languages", () => {
    expect(withRange(uiText("fieldRange", "en"), guests)).toBe("Please enter a number from 1 to 20.");
    expect(withRange(uiText("fieldRange", "am"), guests)).toContain("ከ1 እስከ 20");
  });
  it("puts the limits on the starter's guests input", () => {
    const html = routes()
      .map((r) => render(r)?.html ?? "")
      .find((h) => h.includes('name="guests"'));
    expect(html).toBeDefined();
    const input = /<input[^>]*name="guests"[^>]*>/.exec(html!)![0];
    expect(input).toMatch(/min="1"/);
    expect(input).toMatch(/max="20"/);
    expect(input).toMatch(/step="1"/);
    expect(input).toMatch(/inputmode="numeric"/i);
    // The limits are said under the label, and the input points at that hint.
    const hintId = /aria-describedby="([^"]+)"/.exec(input)![1]!;
    expect(html).toContain(`<p id="${hintId}" class="text-sm text-muted">From 1 to 20</p>`);
  });
});
