import { afterEach, describe, expect, it, vi } from "vitest";
import { demoMeta } from "../src/lib/meta";

describe("demoMeta", () => {
  it("reads the business name and claim link", () => {
    expect(demoMeta(JSON.stringify({ name: "Werka Coffee", claimUrl: "https://gojoline.com/am/claim/werka-demo" }))).toEqual({ name: "Werka Coffee", claimUrl: "https://gojoline.com/am/claim/werka-demo" });
  });
  it("is off without a value, with bad JSON or a link that isn't http(s)", () => {
    expect(demoMeta(undefined)).toBeNull();
    expect(demoMeta("{")).toBeNull();
    expect(demoMeta(JSON.stringify({ name: "x", claimUrl: "javascript:alert(1)" }))).toBeNull();
  });
});

describe("a demo build", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("shows the banner and keeps every page out of search engines", async () => {
    vi.stubEnv("VITE_DEMO", JSON.stringify({ name: "Werka Coffee", claimUrl: "https://gojoline.com/en/claim/werka-demo" }));
    vi.resetModules();
    const { render, isDemo } = await import("../src/entry-server");
    expect(isDemo()).toBe(true);
    const en = render("/")!;
    expect(en.noindex).toBe(true);
    expect(en.head).toContain(`<meta name="robots" content="noindex">`);
    expect(en.html).toContain("Free demo made by Gojoline for Werka Coffee. Not the official website of Werka Coffee.");
    // The header (with its skip link) comes first, then the banner.
    expect(en.html.indexOf("Skip to content")).toBeLessThan(en.html.indexOf("Free demo made by Gojoline"));
    expect(en.html).toContain(`href="https://gojoline.com/en/claim/werka-demo"`);
    const am = render("/am")!;
    expect(am.html).toContain("ጎጆላይን ለWerka Coffee የሠራው ነፃ ናሙና ድረ-ገጽ ነው።");
    // The claim page opens in the language the visitor is reading.
    expect(am.html).toContain(`href="https://gojoline.com/am/claim/werka-demo"`);
  });

  it("a normal build has no banner and stays indexable", async () => {
    vi.resetModules();
    const { render, isDemo } = await import("../src/entry-server");
    expect(isDemo()).toBe(false);
    const page = render("/")!;
    expect(page.noindex).toBeUndefined();
    expect(page.head).not.toContain("noindex");
    expect(page.html).not.toContain("Free demo made by Gojoline");
  });
});
