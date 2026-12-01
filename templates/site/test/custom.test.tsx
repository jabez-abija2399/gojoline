import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";
import * as api from "../src/custom-api";
import { checkCustomContent, missingLanguages } from "../src/lib/custom-content";
import { customIds, loadCustom, registerCustom, type CustomComponent } from "../src/lib/custom";
import { siteSchema } from "../src/lib/schema";
import type { CustomSection, Lang, Site } from "../src/lib/types";
import { sectionRegistry } from "../src/sections/registry";
import { API_EXPORTS, CUSTOM_API_MODULE, MAX_CUSTOM_CHUNK_GZIP, checkCustomProgram, checkCustomSource } from "../scripts/custom-check";
import { loadersModule, usedCustomIds } from "../scripts/custom-sections";
import Sample from "./fixtures/custom-sample";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
/** The fixture as it would sit in src/custom/. */
const sampleSource = read("./fixtures/custom-sample.tsx").replaceAll('"../../src/custom-api"', `"${CUSTOM_API_MODULE}"`);

/** A minimal valid component around a body, for the checker cases. */
const wrap = (body: string, imports = 'import { useSite } from "../custom-api";\nimport type { CustomProps, Text } from "../custom-api";') =>
  `${imports}\nexport default function S({ content }: CustomProps<{ title: Text }>) {\n  const { text } = useSite();\n${body}\n}\n`;

const messages = (src: string) => checkCustomSource(src).map((p) => p.message);

describe("custom section checker", () => {
  it("passes the sample section", () => {
    expect(checkCustomSource(sampleSource)).toEqual([]);
  });

  it.each([
    ["a heading from content", "  return <h2>{text(content.title)}</h2>;"],
    ["state, effects and ids", '  return <div className="grid gap-2" />;', 'import { useEffect, useId, useState } from "react";\nimport { useSite } from "../custom-api";\nimport type { CustomProps, Text } from "../custom-api";'],
    ["a page link and an anchor", '  return <a href="/menu#today" className="btn">{text(content.title)}</a>;'],
    ["punctuation and numbers between words", '  return <p>{text(content.title)} · 2 / 3 —</p>;'],
    ["language checks in code", '  return <p className={1 > 0 ? "a" : "b"}>{text(content.title)}</p>;'],
    ["SVG drawings", '  return <svg viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="4" /></svg>;'],
    ["a timer with a function", "  setTimeout(() => undefined, 10);\n  return null;"],
    ["list index access", "  const xs = [1, 2];\n  const i = 0;\n  return <p>{xs[i]}{xs[0]}</p>;"],
    ["style objects", '  return <div style={{ width: "40%" }} />;'],
    ["an exported type", '  return null;\n}\nexport type Extra = { a: number };\nfunction unused() {'],
  ])("allows %s", (_name, body, imports?: string) => {
    expect(messages(wrap(body, imports))).toEqual([]);
  });

  it.each([
    ["fetch", "  void fetch(\"/x\");\n  return null;", "fetch"],
    ["XMLHttpRequest", "  new XMLHttpRequest();\n  return null;", "XMLHttpRequest"],
    ["WebSocket", '  new WebSocket("/x");\n  return null;', "WebSocket"],
    ["EventSource", '  new EventSource("/x");\n  return null;', "EventSource"],
    ["sendBeacon", '  navigator.sendBeacon("/x");\n  return null;', "navigator"],
    ["sendBeacon on something else", '  const n = { sendBeacon: (x: string) => x };\n  n.sendBeacon("/x");\n  return null;', "sendBeacon"],
    ["eval", '  eval("1");\n  return null;', "eval"],
    ["new Function", '  new Function("return 1");\n  return null;', "Function"],
    ["setTimeout with a string", '  setTimeout("alert(1)", 10);\n  return null;', "needs a function"],
    ["setInterval with a variable", '  const s = "x";\n  setInterval(s, 10);\n  return null;', "needs a function"],
    ["dangerouslySetInnerHTML", '  return <div dangerouslySetInnerHTML={{ __html: "x" }} />;', "dangerouslySetInnerHTML"],
    ["document.cookie", "  return <p>{document.cookie}</p>;", "document"],
    ["cookie through another object", "  const d = { cookie: 1 };\n  return <p>{d.cookie}</p>;", "cookie"],
    ["localStorage", '  localStorage.setItem("a", "b");\n  return null;', "localStorage"],
    ["sessionStorage", '  sessionStorage.setItem("a", "b");\n  return null;', "sessionStorage"],
    ["window.location", '  window.location.href = "/";\n  return null;', "window"],
    ["location", '  location.assign("/x");\n  return null;', "location"],
    ["window.open", '  open("/x");\n  return null;', "open"],
    ["a script tag", "  return <script />;", "<script>"],
    ["an iframe", "  return <iframe />;", "<iframe>"],
    ["a form with an action", '  return <form action="/x" />;', "<form>"],
    ["an input", "  return <input />;", "<input>"],
    ["a raw img", "  return <img />;", "Picture"],
    ["an h1", "  return <h1>{text(content.title)}</h1>;", "SectionTitle"],
    ["an inline event string", '  return <button onclick="alert(1)" />;', "inline event"],
    ["an event handler as a string", '  return <button onClick="alert(1)" />;', "must be a function"],
    ["a ref", "  return <div ref={null} />;", "ref attribute"],
    ["spread attributes", "  const p = {};\n  return <div {...p} />;", "Spread"],
    ["hard-coded words", "  return <p>Welcome to our shop</p>;", "Words in the code"],
    ["hard-coded words as a string child", '  return <p>{"Welcome"}</p>;', "Words in the code"],
    ["hard-coded words in a condition", '  return <p>{1 > 0 ? "Open" : "Closed"}</p>;', "Words in the code"],
    ["hard-coded Text objects", '  return <p>{text({ en: "Hello" })}</p>;', "Words in the code"],
    ["hard-coded alt text", '  return <span aria-label="Close" />;', "aria-label"],
    ["an outside address", '  return <a href="https://evil.example">{text(content.title)}</a>;', "Addresses can't"],
    ["an address in a string", '  const u = "https://evil.example/x";\n  return <p>{u.length}</p>;', "Addresses can't"],
    ["a javascript: link", '  return <a href="javascript:alert(1)">{text(content.title)}</a>;', "Addresses can't"],
    ["fixed positioning", '  return <div className="fixed inset-0" />;', "fixed"],
    ["fixed in a style", '  return <div style={{ position: "fixed" }} />;', "fixed"],
    ["constructor tricks", "  const f = (() => 0).constructor;\n  return <p>{String(f)}</p>;", "constructor"],
    ["prototype tricks", '  const p = Object.getPrototypeOf(() => 0);\n  return <p>{String(p)}</p>;', "getPrototypeOf"],
    ["string keys", '  const o = { a: 1 };\n  return <p>{o["a"]}</p>;', "dot access"],
    ["built keys", '  const o = { a: 1 };\n  return <p>{o[`a`]}</p>;', "dot access"],
    ["event targets", "  return <button onClick={(e) => e.currentTarget.blur()} />;", "currentTarget"],
    ["dynamic import", '  void import("./x");\n  return null;', "Dynamic import"],
    ["globalThis", "  return <p>{String(globalThis)}</p>;", "globalThis"],
    ["classes", "  class A {}\n  return <p>{String(A)}</p>;", "classes"],
  ])("refuses %s", (_name, body, expected) => {
    const found = messages(wrap(body));
    expect(found.join(" | ")).toContain(expected);
  });

  it.each([
    ["another module", 'import { x } from "./other";'],
    ["react-dom", 'import { createPortal } from "react-dom";'],
    ["useRef", 'import { useRef } from "react";'],
    ["createElement", 'import { createElement } from "react";'],
    ["a default import of react", 'import React from "react";'],
    ["a namespace import", 'import * as R from "react";'],
    ["an unknown API name", 'import { secret } from "../custom-api";'],
    ["a side-effect import", 'import "../custom-api";'],
  ])("refuses importing %s", (_name, imports) => {
    expect(messages(`${imports}\nexport default function S() { return null; }\n`).length).toBeGreaterThan(0);
  });

  it("needs exactly one default component and nothing else exported", () => {
    expect(messages("export function A() { return null; }")).toContainEqual(expect.stringContaining("Only the default"));
    expect(messages("const a = 1;")).toContainEqual(expect.stringContaining("Export exactly one"));
  });

  it("reports syntax errors with their line", () => {
    const problems = checkCustomSource("export default function S() {\n  return <div>;\n}\n");
    expect(problems[0]?.message).toMatch(/^Syntax:/);
    expect(problems[0]?.line).toBeGreaterThan(0);
  });

  it("refuses code over the size cap before parsing it", () => {
    const big = wrap(`  return null;\n}\n${"// x\n".repeat(4000)}function z() {`);
    expect(messages(big)[0]).toMatch(/limit is 12000/);
  });

  it("can't be fooled by comments or strings that look like code", () => {
    expect(messages(wrap('  // fetch("/x") window.location\n  const s = "fetch(x)";\n  return <p className={s} />;'))).toEqual([]);
  });

  it("the build's chunk budget is the checker's", () => {
    expect(read("../scripts/custom-budget.mjs")).toContain(`const MAX_GZIP = ${MAX_CUSTOM_CHUNK_GZIP.toLocaleString("en-US").replace(/,/g, "_")};`);
  });

  it("names exactly what src/custom-api.ts exports", () => {
    expect(new Set(Object.keys(api))).toEqual(API_EXPORTS);
  });

  it("refuses [ ] with anything but a number, using types (in the build)", () => {
    const dir = mkdtempSync(join(tmpdir(), "custom-"));
    const file = join(dir, "x.ts");
    writeFileSync(file, 'const xs = [1, 2];\nconst i = 1;\nconst k = "con" + "structor";\nconst o: Record<string, number> = {};\nexport const a = xs[i] + xs[0];\nexport const b = o[k];\n');
    const found = checkCustomProgram([file], { strict: true, types: [], noEmit: true });
    expect([...found.values()].flat().map((p) => p.line)).toEqual([6]);
  });
});

const section = (content: CustomSection["content"]): CustomSection => ({ type: "custom", id: "roast-steps", name: "Roast steps", content });
const sampleContent = (languages: Lang[]): CustomSection["content"] => {
  const say = (en: string, am: string) => Object.fromEntries(languages.map((l) => [l, l === "en" ? en : am]));
  return {
    heading: say("From bean to cup", "ከፍሬ እስከ ስኒ"),
    intro: say("How we roast every morning", "በየማለዳው እንዴት እንደምንቆላ"),
    steps: [
      { title: say("Pick", "መልቀም"), body: say("Ripe cherries only", "የበሰሉ ፍሬዎች ብቻ"), photo: { src: "/stock/coffee-ceremony-jebena.webp", alt: say("A jebena", "ጀበና"), width: 800, height: 600 } },
      { title: say("Roast", "መቁላት"), body: say("Slowly, by hand", "ቀስ ብሎ፣ በእጅ") },
      { title: say("Brew", "ማፍላት"), body: say("In a clay jebena", "በሸክላ ጀበና") },
    ],
    price: { amountMinor: 15000, currency: "ETB" },
    more: say("Show all steps", "ሁሉንም ደረጃዎች አሳይ"),
    less: say("Show fewer", "ጥቂት አሳይ"),
    book: say("Book a tasting", "ቅምሻ ያስይዙ"),
  };
};

describe("custom section content", () => {
  it("accepts words, pictures, links, prices, numbers and switches in groups and lists", () => {
    expect(checkCustomContent({ ...sampleContent(["en", "am"]), count: 3, open: true, cta: { label: { en: "Go" }, href: "#booking" } })).toEqual([]);
  });

  it.each([
    ["a plain string", { title: "Hello" }, "never a plain string"],
    ["null", { title: null }, "only words"],
    ["a bad link", { go: { label: { en: "Go" }, href: "javascript:alert(1)" } }, "Links must be"],
    ["a bad picture", { photo: { src: "http://x", alt: { en: "x" } } }, "Image src"],
    ["a float price", { price: { amountMinor: 1.5, currency: "ETB" } }, "int"],
    ["empty words", { title: { en: " " } }, "at least one language"],
    ["odd keys", { "bad-key": { en: "x" } }, "camelCase"],
    ["too deep", { a: { b: { c: { d: { e: { f: { en: "x" } } } } } } }, "nested"],
    ["too long", { a: { en: "x".repeat(3000) }, b: { en: "x".repeat(3000) }, c: { en: "x".repeat(3000) }, d: { en: "x".repeat(3000) }, e: { en: "x".repeat(3000) } }, "longer than"],
  ])("refuses %s", (_name, content, expected) => {
    expect(checkCustomContent(content).map((p) => p.message).join(" | ")).toContain(expected);
  });

  it("needs every word in every language of the site", () => {
    expect(missingLanguages(sampleContent(["en"]), ["en", "am"]).length).toBeGreaterThan(5);
    expect(missingLanguages(sampleContent(["en", "am"]), ["en", "am"])).toEqual([]);
  });

  it("is a valid section of a site only with both languages, a unique id and its words in each", () => {
    const site = JSON.parse(read("../presets/cafe.json")) as Site;
    site.languages = ["en", "am"];
    site.pages[0]!.sections.push(section(sampleContent(["en", "am"])));
    expect(siteSchema.safeParse(site).success).toBe(true);
    expect(sectionRegistry.custom.schema.safeParse(section(sampleContent(["en"]))).success).toBe(true);

    const oneLanguage = structuredClone(site);
    (oneLanguage.pages[0]!.sections.at(-1) as CustomSection).content = sampleContent(["en"]);
    const issues = siteSchema.safeParse(oneLanguage).error?.issues ?? [];
    expect(issues.some((i) => i.path.includes("content") && /Amharic/.test(i.message))).toBe(true);

    const twice = structuredClone(site);
    twice.pages[0]!.sections.push(section(sampleContent(["en", "am"])));
    expect(siteSchema.safeParse(twice).error?.issues.map((i) => i.message)).toContain("Custom section ids must be unique across the site");

    const badId = structuredClone(site);
    (badId.pages[0]!.sections.at(-1) as CustomSection).id = "Main";
    expect(siteSchema.safeParse(badId).success).toBe(false);
  });
});

describe("custom section rendering", () => {
  const site = JSON.parse(read("../presets/cafe.json")) as Site;
  site.languages = ["en", "am"];
  site.pages[0]!.sections.splice(1, 0, section(sampleContent(["en", "am"])));
  registerCustom("roast-steps", Sample as unknown as CustomComponent);

  it.each([
    ["en", ["From bean to cup", "Ripe cherries only", "Show all steps", "150 Birr", 'href="#booking"']],
    ["am", ["ከፍሬ እስከ ስኒ", "የበሰሉ ፍሬዎች ብቻ", "ሁሉንም ደረጃዎች አሳይ", "150 ብር"]],
  ] as const)("prerenders in %s inside its own frame", (lang, expected) => {
    const html = renderToString(<App site={site} page={site.pages[0]!} lang={lang} />);
    expect(html).toContain('id="roast-steps" data-custom="roast-steps"');
    for (const words of expected) expect(html).toContain(words);
  });

  it("draws nothing (and the page still renders) when its code isn't loaded", () => {
    const other = structuredClone(site);
    (other.pages[0]!.sections[1] as CustomSection).id = "not-loaded";
    const html = renderToString(<App site={other} page={other.pages[0]!} lang="en" />);
    expect(html).not.toContain("not-loaded");
    expect(html).toContain("</main>");
  });

  it("loads only the sections a page shows, once", async () => {
    let calls = 0;
    const loaders = { "a-one": async () => ((calls += 1), { default: () => null }), "b-two": async () => ((calls += 1), { default: () => null }) };
    const ids = customIds([{ sections: [section({}), { ...section({}), id: "a-one" }] }]);
    expect(ids).toEqual(["roast-steps", "a-one"]);
    await loadCustom(ids, loaders);
    await loadCustom(ids, loaders);
    expect(calls).toBe(1);
  });
});

describe("custom sections in the build", () => {
  it("makes one loader per used section whose code exists", () => {
    const dir = mkdtempSync(join(tmpdir(), "site-"));
    mkdirSync(join(dir, "custom"));
    const json = JSON.stringify({ pages: [{ sections: [{ type: "custom", id: "roast-steps" }, { type: "custom", id: "gone" }, { type: "custom", id: "../evil" }, { type: "hero" }] }] });
    const ids = usedCustomIds(json, (p) => p.endsWith("/src/custom/roast-steps.tsx"));
    expect(ids).toEqual(["roast-steps"]);
    expect(loadersModule(ids)).toContain('"roast-steps": () => import("/src/custom/roast-steps.tsx")');
    expect(usedCustomIds("not json")).toEqual([]);
  });
});
