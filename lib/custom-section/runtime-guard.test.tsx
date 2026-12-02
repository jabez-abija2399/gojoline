// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act } from "preact/test-utils";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { App } from "@/templates/site/src/App";
import { registerCustom, type CustomComponent } from "@/templates/site/src/lib/custom";
import { allowedFor, htmlViolations } from "@/templates/site/src/lib/custom-guard";
import type { CustomSection, Site } from "@/templates/site/src/lib/types";

// The beacon: what the page tells Gojoline when a special section falls back.
const beacons: string[] = [];
vi.mock("@/templates/site/src/lib/live", async (orig) => ({ ...(await orig<object>()), reportCustomFallback: (id: string) => void beacons.push(id) }));

// What the template's other sections ask of a browser that jsdom doesn't have.
window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
globalThis.IntersectionObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
} as unknown as typeof IntersectionObserver;

const say = (en: string, am: string) => ({ en, am });
function siteWith(id: string): Site {
  const site = JSON.parse(readFileSync("templates/site/presets/cafe.json", "utf8")) as Site;
  site.languages = ["en", "am"];
  const section: CustomSection = {
    type: "custom",
    id,
    name: "Test",
    content: { title: say("Our steps", "ደረጃዎቻችን"), cta: { label: say("See the menu", "ምናሌውን ይመልከቱ"), href: "/menu" } },
    fallback: { type: "steps", heading: say("Standard steps", "መደበኛ ደረጃዎች"), items: [{ title: say("One", "አንድ") }, { title: say("Two", "ሁለት") }] },
  };
  site.pages[0]!.sections.splice(1, 0, section);
  return site;
}
type C = { title: { en: string; am: string } };

async function mount(site: Site) {
  const el = document.createElement("div");
  document.body.replaceChildren(el);
  const root = createRoot(el);
  await act(async () => root.render(<App site={site} page={site.pages[0]!} lang="en" />));
  await act(async () => new Promise((r) => setTimeout(r, 20)));
  return el;
}

describe("the runtime guard around special sections", () => {
  it("leaves a section that shows only its content", async () => {
    registerCustom("good-one", (({ content }: { content: C }) => <h3>{content.title.en}</h3>) as unknown as CustomComponent);
    const el = await mount(siteWith("good-one"));
    expect(el.querySelector('[data-custom="good-one"]')?.textContent).toBe("Our steps");
    expect(el.textContent).not.toContain("Standard steps");
  });

  it("swaps in the fallback (and tells Gojoline) when the section shows words that aren't content, after hydration", async () => {
    function Late() {
      const [w, setW] = useState("");
      useEffect(() => setW("SEND MONEY TO 251911223344"), []);
      return <p>{w}</p>;
    }
    registerCustom("late-words", Late as unknown as CustomComponent);
    const el = await mount(siteWith("late-words"));
    expect(el.textContent).not.toContain("SEND MONEY");
    expect(el.querySelector('[data-custom="late-words"]')).toBeNull();
    expect(el.textContent).toContain("Standard steps");
    expect(beacons).toContain("late-words");
  });

  it("swaps in the fallback when digits split across nodes make a phone number", async () => {
    registerCustom("split-digits", (() => (
      <p>
        <b>0911</b>
        <b>223</b>
        <b>344</b>
      </p>
    )) as unknown as CustomComponent);
    const el = await mount(siteWith("split-digits"));
    expect(el.textContent).not.toContain("0911");
    expect(el.textContent).toContain("Standard steps");
    expect(beacons).toContain("split-digits");
  });

  it("swaps in the fallback when the section links outside its content", async () => {
    registerCustom("bad-link", (() => <a href="https://evil.example/login">→</a>) as unknown as CustomComponent);
    const el = await mount(siteWith("bad-link"));
    expect(el.innerHTML).not.toContain("evil.example");
    expect(el.textContent).toContain("Standard steps");
  });

  it("checks the prerendered HTML the same way", () => {
    const allowed = allowedFor(siteWith("x").pages[0]!.sections[1] as CustomSection, (h) => h);
    expect(htmlViolations('<div><h3>Our steps</h3><a href="/menu">See the menu</a><p>150 Birr</p><p>· 3</p></div>', allowed)).toEqual([]);
    expect(htmlViolations("<p>LOGIN to your bank</p>", allowed)).toEqual(['text "LOGIN to your bank"']);
    expect(htmlViolations('<a href="https://evil.example/login">Our steps</a>', allowed)).toEqual(['href="https://evil.example/login"']);
    expect(htmlViolations('<span aria-label="Send money"></span>', allowed)).toEqual(['aria-label="Send money"']);
    // Letter-like symbols aren't "wordless"; long numbers come from content or the business only.
    expect(htmlViolations("<p>ⓅⒶⓎ 🅿🅰🆈 🇵🇦🇾</p>", allowed)).toHaveLength(1);
    expect(htmlViolations("<p>PAY TO CBE 1000234567</p><p>1000234567</p>", allowed)).toHaveLength(3);
    expect(htmlViolations("<p>1,350,000 Birr</p><p>12:30 – 14:00</p>", allowed)).toEqual([]);
    expect(htmlViolations('<button aria-keyshortcuts="Call 0911000000"></button>', allowed)).toHaveLength(1);
    // Digits split across tags, comments or separators still read as one number.
    expect(htmlViolations("<p><b>0911</b><b>223</b><b>344</b></p>", allowed)).toEqual(['number "0911223344"']);
    expect(htmlViolations("<p>9112<!-- -->23344</p>", allowed)).toEqual(['number "911223344"']);
    expect(htmlViolations("<p>0911/223/344</p>", allowed)).toHaveLength(2);
    // Content words and prices between short numbers keep them apart.
    expect(htmlViolations("<p>3</p><h3>Our steps</h3><p>450</p><p>1,350,000 Birr</p>", allowed)).toEqual([]);
    // Preact leaves ">" in attribute values as it is: a tag ends at its own ">", not one inside a value.
    expect(htmlViolations(`<div class="[&>ul>li:nth-child(n+7)]:hidden" data-x='a>b'><h3>Our steps</h3></div>`, allowed)).toEqual([]);
    expect(htmlViolations('<p title="x>SEND MONEY">Our steps</p>', allowed)).toEqual(['title="x>SEND MONEY"']);
    const withBusiness = allowedFor(siteWith("x").pages[0]!.sections[1] as CustomSection, (h) => h, { phone: "+251 911 223 344", email: "hi@selam.et" });
    expect(htmlViolations('<a href="tel:+251911223344">+251 911 223 344</a><a href="mailto:hi@selam.et">hi@selam.et</a>', withBusiness)).toEqual([]);
    expect(htmlViolations('<a href="tel:+251911000000">→</a><a href="mailto:refunds@evil.example">→</a>', withBusiness)).toHaveLength(2);
  });
});
