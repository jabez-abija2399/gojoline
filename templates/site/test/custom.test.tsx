import { randomBytes } from "node:crypto";
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";
import * as api from "../src/custom-api";
import { checkCustomContent, missingLanguages } from "../src/lib/custom-content";
import { customIds, loadCustom, registerCustom, type CustomComponent } from "../src/lib/custom";
import { LONG_NUMBER as GUARD_LONG, WORDLESS as GUARD_WORDLESS } from "../src/lib/custom-guard";
import { LONG_NUMBER, WORDLESS } from "../scripts/custom-rules";
import { siteSchema } from "../src/lib/schema";
import type { CustomSection, Lang, Site } from "../src/lib/types";
import { sectionRegistry } from "../src/sections/registry";
import { API_EXPORTS, CUSTOM_API_MODULE, MAX_CUSTOM_CHUNK_GZIP, PURE_GLOBALS, checkCustomSource, codeAnchors, codeStrings } from "../scripts/custom-check";
import { loadersModule, usedCustomIds } from "../scripts/custom-sections";
import { CUSTOM_STUB, usedIcons } from "../scripts/only-used-styles";
import * as customLib from "../src/lib/custom";
// @ts-expect-error: a plain .mjs build script without types.
import { budgetProblems } from "../scripts/custom-budget.mjs";
import Sample from "./fixtures/custom-sample";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
/** The fixture as it would sit in src/custom/. */
const sampleSource = read("./fixtures/custom-sample.tsx").replaceAll('"../../src/custom-api"', `"${CUSTOM_API_MODULE}"`);

/** A minimal valid component around a body, for the checker cases. */
const wrap = (body: string, imports = 'import { useSite } from "../custom-api";\nimport type { CustomProps, Text } from "../custom-api";') =>
  `${imports}\nimport type { Link } from "../custom-api";\nexport default function S({ content }: CustomProps<{ title: Text; cta: Link }>) {\n  const { text } = useSite();\n${body}\n}\n`;

const messages = (src: string) => checkCustomSource(src).map((p) => p.message);
const poc = (name: string) => read(`./fixtures/attacks/${name}`);

describe("custom section checker", () => {
  it("passes the sample section", () => {
    expect(checkCustomSource(sampleSource)).toEqual([]);
  });

  it.each([
    ["a heading from content", "  return <h2>{text(content.title)}</h2>;"],
    ["state, effects and ids", '  const id = useId();\n  const [n, setN] = useState(0);\n  useEffect(() => undefined, []);\n  return <div id={id} className="grid gap-2" onClick={() => setN(n + 1)} />;', 'import { useEffect, useId, useState } from "react";\nimport { useSite } from "../custom-api";\nimport type { CustomProps, Text } from "../custom-api";'],
    ["a page link and an anchor", '  return <a href="/menu#today" className="underline">{text(content.title)}</a>;'],
    ["punctuation and numbers between words", "  return <p>{text(content.title)} · 2 / 3 —</p>;"],
    ["language checks in code", '  const { lang } = useSite();\n  return <p className={lang === "am" ? "text-lg" : "text-base"}>{text(content.title)}</p>;'],
    ["SVG drawings", '  return <svg viewBox="0 0 10 10" aria-hidden="true" fill="currentColor"><circle cx="5" cy="5" r="4" /></svg>;'],
    ["a timer with a function, in an effect", "  useEffect(() => {\n    const id = setTimeout(() => undefined, 10);\n    return () => clearTimeout(id);\n  }, []);\n  return null;", 'import { useEffect } from "react";\nimport { useSite } from "../custom-api";\nimport type { CustomProps, Text } from "../custom-api";'],
    ["a number index and at()", "  const xs = [1, 2];\n  return <p>{xs[0]}{at(xs, 1)}</p>;", 'import { at, useSite } from "../custom-api";\nimport type { CustomProps, Text } from "../custom-api";'],
    ["stagger for the reveal", '  return <ol>{[1, 2].map((n, i) => <li key={i} className="reveal" style={stagger(i)}>{n}</li>)}</ol>;', 'import { stagger, useSite } from "../custom-api";\nimport type { CustomProps, Text } from "../custom-api";'],
    ["class names joined with spaces", '  const on = true;\n  return <div className={"card p-4 " + (on ? "bg-primary text-on-primary" : "bg-surface") + ` rounded-site`} />;'],
    ["a handler declared once, without the event", "  const go = () => undefined;\n  return <button type=\"button\" onClick={go} />;"],
    ["an icon by its written-out name", '  return <Icon className="size-6" name="star" />;', 'import { Icon, useSite } from "../custom-api";\nimport type { CustomProps, Text } from "../custom-api";'],
    ["a content link", "  return <ContentLink link={content.cta} />;", 'import { ContentLink, useSite } from "../custom-api";\nimport type { CustomProps, Text } from "../custom-api";'],
    ["an exported type", "  return null;\n}\nexport type Extra = { a: number };\nfunction unused() {"],
    ["the business phone and email", '  return <p><BusinessLink kind="phone" /> · <BusinessLink kind="email" className="underline" /></p>;', 'import { BusinessLink, useSite } from "../custom-api";\nimport type { CustomProps, Text } from "../custom-api";'],
    ["simple shapes with numbers", '  return <svg viewBox="0 0 10 10" aria-hidden="true"><rect x={1} y="2" width="50%" height={3} /><line x1={0} y1={0} x2={10} y2={10} stroke="currentColor" /></svg>;'],
    ["short numbers and prices in text", "  return <p>3 × 450 · 12:30 (2) → 15%</p>;"],
    ["a selected item in a loop, on state", '  const [open, setOpen] = useState(0);\n  return <ul>{[1, 2].map((n, i) => <li key={n} className={i === open ? "font-bold" : "font-normal"} aria-current={open === i}><button type="button" onClick={() => setOpen(i)}>{n}</button></li>)}</ul>;', 'import { useState } from "react";\nimport { useSite } from "../custom-api";\nimport type { CustomProps, Text } from "../custom-api";'],
    ["items the visitor ticks, in a loop", '  const [done, setDone] = useState<number[]>([]);\n  return <ul>{[1, 2].map((n, i) => <li key={n} className={done.includes(i) ? "line-through" : ""}><button type="button" aria-pressed={done.includes(i)} onClick={() => setDone([...done, i])}>{n}</button></li>)}</ul>;', 'import { useState } from "react";\nimport { useSite } from "../custom-api";\nimport type { CustomProps, Text } from "../custom-api";'],
    ["optional content in a loop, shown when there", '  return <ul>{[content.title].map((t, i) => <li key={i}>{t && <span>{text(t)}</span>}</li>)}</ul>;'],
    ["a small component of its own", "  function Row({ n }: { n: number }) {\n    return <li>{n}</li>;\n  }\n  return <ul><Row n={1} /><Row n={2} /></ul>;"],
    ["as const", "  const xs = [1, 2] as const;\n  return <p>{xs[0]}</p>;"],
  ])("allows %s", (_name, body, imports?: string) => {
    expect(messages(wrap(body, imports))).toEqual([]);
  });

  it.each([
    ["fetch", '  void fetch("/x");\n  return null;', "fetch"],
    ["XMLHttpRequest", "  new XMLHttpRequest();\n  return null;", "XMLHttpRequest"],
    ["WebSocket", '  new WebSocket("/x");\n  return null;', "WebSocket"],
    ["EventSource", '  new EventSource("/x");\n  return null;', "EventSource"],
    ["sendBeacon", '  navigator.sendBeacon("/x");\n  return null;', "navigator"],
    ["sendBeacon on something else", "  const n = { s: 1 };\n  void n.sendBeacon;\n  return null;", "sendBeacon"],
    ["eval", '  eval("1");\n  return null;', "eval"],
    ["(0, eval)", '  (0, eval)("1");\n  return null;', "eval"],
    ["new Function", '  new Function("return 1");\n  return null;', "Function"],
    ["setTimeout with a string", '  setTimeout("alert(1)", 10);\n  return null;', "needs a function"],
    ["dangerouslySetInnerHTML", '  return <div dangerouslySetInnerHTML={{ __html: "x" }} />;', "dangerouslySetInnerHTML"],
    ["document.cookie", "  return <p>{document.cookie}</p>;", "document"],
    ["cookie through another object", "  const d = { a: 1 };\n  return <p>{String(d.cookie)}</p>;", "cookie"],
    ["localStorage", "  localStorage.clear();\n  return null;", "localStorage"],
    ["window.location", "  window.location.reload();\n  return null;", "window"],
    ["window.open", "  open();\n  return null;", "open"],
    ["a script tag", "  return <script />;", "<script>"],
    ["an iframe", "  return <iframe />;", "<iframe>"],
    ["a form", "  return <form />;", "<form>"],
    ["an input", "  return <input />;", "<input>"],
    ["a raw img", "  return <img />;", "Picture"],
    ["an h1", "  return <h1>{text(content.title)}</h1>;", "SectionTitle"],
    ["an inline event string", '  return <button onclick="alert(1)" />;', "onclick"],
    ["an event handler as a string", '  return <button onClick="alert(1)" />;', "no parameters"],
    ["an event handler that takes the event", "  return <button onClick={(e) => e} />;", "no parameters"],
    ["a setter as the handler (it would get the event)", "  const [v, setV] = useState(0);\n  return <button onClick={setV}>{v}</button>;", "no parameters"],
    ["a ref", "  return <div ref={null} />;", "ref attribute"],
    ["spread attributes", "  const p = {};\n  return <div {...p} />;", "Spread"],
    ["hard-coded words", "  return <p>Welcome to our shop</p>;", "Words or letter-like signs"],
    ["hard-coded words as a string child", '  return <p>{"Welcome"}</p>;', "Words in the code"],
    ["hard-coded words in a condition", '  return <p>{1 > 0 ? "Open" : "Closed"}</p>;', "Words in the code"],
    ["hard-coded Text objects", '  return <p>{text({ en: "Hello" })}</p>;', "Words in the code"],
    ["words through a helper", '  const join = (...p: string[]) => p.join("");\n  return <span>{join("Visit ", "another store")}</span>;', "Words in the code"],
    ["hard-coded alt text", '  return <span aria-label="Close" />;', "Words in the code"],
    ["a literal id", '  return <span id="site-data" />;', "Words in the code"],
    ["an outside address", '  return <a href="https://evil.example">{text(content.title)}</a>;', "Addresses can't"],
    ["a protocol-relative link", '  return <a href="//1234567890">{text(content.title)}</a>;', "Addresses can't"],
    ["a built link", '  const u = "/" + "/evil";\n  return <a href={u}>{text(content.title)}</a>;', "href must be written out"],
    ["a javascript: link", '  return <a href="javascript:alert(1)">{text(content.title)}</a>;', "Addresses can't"],
    ["target and rel", '  return <a href="/x" target="_blank">{text(content.title)}</a>;', "target attribute"],
    ["href outside <a>", '  return <svg><path href="/x" /></svg>;', "href is only for <a>"],
    ["fixed positioning", '  return <div className="fixed inset-0" />;', "fixed"],
    ["fixed glued from pieces", '  return <div className={"fix" + "ed inset-0"} />;', "Join class names"],
    ["class names from a variable", '  const c = 1 > 0;\n  return <div className={c ? text(content.title) : ""} />;', "Write class names out"],
    ["a palette colour", '  return <div className="text-red-500" />;', "palette"],
    ["an arbitrary value", '  return <div className="bg-[#f00]" />;', "arbitrary"],
    ["small text classes", '  return <p className="text-xs uppercase" />;', "font, case"],
    ["style objects", '  return <div style={{ width: "40%" }} />;', "stagger"],
    ["constructor tricks", "  const f = (() => 0).constructor;\n  return <p>{String(f)}</p>;", "constructor"],
    ["prototype tricks", "  const p = Object.getPrototypeOf(() => 0);\n  return <p>{String(p)}</p>;", "getPrototypeOf"],
    ["getOwnPropertyDescriptor", "  const d = Object.getOwnPropertyDescriptor(Object, 1);\n  return <p>{String(d)}</p>;", "getOwnPropertyDescriptor"],
    ["Reflect", "  const g = Reflect.get(Object, 1);\n  return <p>{String(g)}</p>;", "Reflect"],
    ["string keys", '  const o = { a: 1 };\n  return <p>{o["a"]}</p>;', "Inside [ ]"],
    ["template keys", "  const o = { a: 1 };\n  return <p>{o[`a`]}</p>;", "Inside [ ]"],
    ["variable keys", "  const o = [1];\n  const k = 0;\n  return <p>{o[k]}</p>;", "Inside [ ]"],
    ["optional-chained keys", "  const o = [1];\n  const k = 0;\n  return <p>{o?.[k]}</p>;", "Inside [ ]"],
    ["computed keys in a pattern", "  const k = 0;\n  const { [k]: w } = { a: 1 };\n  return <p>{String(w)}</p>;", "Computed keys"],
    ["type casts", "  const n = 0 as number;\n  return <p>{n}</p>;", "Type casts"],
    ["angle-bracket casts", "  const n = <number>0;\n  return <p>{n}</p>;", "Syntax"],
    ["any", "  const n: any = 0;\n  return <p>{n}</p>;", "`any`"],
    ["unknown", "  const n: unknown = 0;\n  return <p>{String(n)}</p>;", "`any` and `unknown`"],
    ["arguments", "  function f() { return arguments; }\n  return <p>{String(f())}</p>;", "arguments"],
    ["this", "  function f() { return this; }\n  return <p>{String(f())}</p>;", "`this`"],
    ["getters", "  const o = { get a() { return 1; } };\n  return <p>{o.a}</p>;", "Getters"],
    ["numbers spelled as letters", "  return <p>{(123).toString(36)}</p>;", "toString"],
    ["fromCharCode", "  return <p>{String.fromCharCode(119)}</p>;", "fromCharCode"],
    ["new on anything else", "  const m = new Uint8Array(1);\n  return <p>{m.length}</p>;", "`new`"],
    ["hiding an API name", "  const formHref = (x: number) => x;\n  return <p>{formHref(1)}</p>;", "imported helper"],
    ["a picture or link object written in code", '  const img = { src: "/1.webp" };\n  return <p>{String(img)}</p>;', 'with "src"'],
    ["globalThis", "  return <p>{String(globalThis)}</p>;", "globalThis"],
    ["letter-like symbols", "  return <p>ⓅⒶⓎ 🅿🅰🆈 🇵🇦🇾 ⒜ Ⅰ ™</p>;", "letter-like"],
    ["letter-like symbols in a string", '  const w = "Ⓐ";\n  return <p className={w ? "a" : "b"} />;', "letter-like"],
    ["a phone number written in text", "  return <p>0911 223 344 5</p>;", "More than 5 digits in a row"],
    ["a long number literal", "  return <p>{251911223344}</p>;", "longer than 5 digits"],
    ["a tel: link written in code", '  return <a href="tel:+251911000000">{text(content.title)}</a>;', "href="],
    ["a mailto: link written in code", '  return <a href="mailto:a@b.co">{text(content.title)}</a>;', "href="],
    ["a path drawing", '  return <svg><path d="M2 2 V28" /></svg>;', "<path>"],
    ["a polygon", '  return <svg><polygon points="0,0 1,1" /></svg>;', "<polygon>"],
    ["SVG text", "  return <svg><text>{text(content.title)}</text></svg>;", "<text>"],
    ["shapes made in a loop", "  return <svg>{[1, 2].map((i) => <rect key={i} x={i} />)}</svg>;", "never made in a loop"],
    ["too many shapes", `  return <svg>${"<rect x={1} />".repeat(7)}</svg>;`, "At most 6 shapes"],
    ["a ticked list seeded by the code", '  const [done] = useState<number[]>([1, 5, 6]);\n  return <div>{[0, 1, 2].map((n) => <span key={n} className={done.includes(n) ? "bg-primary" : ""} />)}</div>;', "looks can't follow the data"],
    ["bit operations", "  return <p>{(5 & 4) | (1 << 2)}</p>;", "Bit operations"],
    ["bit negation", "  return <p>{~5}</p>;", "Bit operations (~)"],
    ["a class chosen from data in a loop", '  return <div>{[1, 0, 1].map((b, i) => <span key={i} className={b === 1 ? "bg-primary" : ""} />)}</div>;', "looks can't follow the data"],
    ["an element chosen from data in a loop", '  return <div>{[1, 0, 1].map((b, i) => (b === 1 ? <b key={i} /> : <i key={i} />))}</div>;', "looks can't follow the data"],
    ["an element drawn or not from data in a loop", '  return <div>{[1, 0, 1].map((b, i) => b > 0 && <b key={i} />)}</div>;', "looks can't follow the data"],
    ["an attribute from data in a loop", '  return <div>{[1, 0].map((b, i) => <progress key={i} value={b} max={1} />)}</div>;', "looks can't follow the data"],
    ["a helper component styled by its props", '  return <Dot on={true} />;\n}\nfunction Dot({ on }: { on: boolean }) {\n  return <span className={on ? "bg-primary" : ""} />;', "looks can't follow the data"],
    ["numbers side by side", "  return <p>{9112}{23344}</p>;", "side by side"],
    ["digits split across tags", "  return <p><b>0911</b><b>223</b><b>344</b><b>556</b></p>;", "digits in all"],
    ["a number with slashes", "  return <p>0911/223/344</p>;", "More than 5 digits"],
    ["a word-bearing aria attribute", '  return <button type="button" aria-keyshortcuts="1" />;', "aria-keyshortcuts attribute"],
    ["aria-braillelabel", '  return <button type="button" aria-braillelabel="1" />;', "aria-braillelabel attribute"],
    ["pushing into a list", "  const xs = [1];\n  xs.push(2);\n  return <p>{xs[0]}</p>;", ".push"],
    ["setting an index", "  const xs = [1];\n  xs[0] = 2;\n  return <p>{xs[0]}</p>;", "Only plain names may be assigned"],
    ["setting a property", "  const o = { a: 1 };\n  o.a = 2;\n  return <p>{o.a}</p>;", "Only plain names may be assigned"],
    ["a regular expression", '  const r = /a/;\n  return <p>{String(r.lastIndex)}</p>;', "Regular expressions"],
    ["a type predicate", "  function ok(n: number): n is 1 {\n    return n === 1;\n  }\n  return <p>{ok(1) ? 1 : 0}</p>;", "Type predicates"],
    ["JSON.stringify", "  return <p>{JSON.stringify(1).length}</p>;", "stringify"],
    ["a pattern's source", "  return <p>{String(0).source}</p>;", ".source"],
    ["three levels of loops", "  return <p>{[1].map(() => [1].map(() => [1].map(() => 1)))}</p>;", "two levels of loops"],
    ["Array.from lengths over 1000 together", "  const a = Array.from({ length: 600 }, () => 1);\n  const b = Array.from({ length: 600 }, () => 1);\n  return <p>{a.length + b.length}</p>;", "together"],
    ["a type-level program", "  type D = `${number}`;\n  const d: D = `1`;\n  return <p>{d.length}</p>;", "plain types"],
    ["non-ASCII in a class name", '  return <p className="ⓐ" />;', "plain ASCII"],
    ["a component that draws itself", "  function A(): JSX.Element {\n    return <div><A /></div>;\n  }\n  return <A />;", "recursion"],
    ["an undeclared component", "  return <Other />;", "components declared in this file"],
    ["an icon whose name is chosen in code", '  const on = 1 > 0;\n  return <Icon name={on ? "star" : "check"} />;', "<Icon> needs its name written out"],
    ["classes", "  class A {}\n  return <p>{String(A)}</p>;", "classes"],
    ["dynamic import", '  void import("./x");\n  return null;', "Dynamic import"],
  ])("refuses %s", (_name, body, expected) => {
    const found = messages(wrap(body, 'import { useState } from "react";\nimport { useSite } from "../custom-api";\nimport type { CustomProps, Text } from "../custom-api";'));
    expect(found.join(" | ")).toContain(expected);
  });

  // Reviewers' attacks (2026-12-01) and variants: each must be refused, whatever else it does.
  it.each(readdirSync(new URL("./fixtures/attacks/", import.meta.url)).filter((f) => f.endsWith(".tsx")))("refuses attack %s", (name) => {
    expect(messages(poc(name)).length).toBeGreaterThan(0);
  });

  it("reads no built-in name but the pure ones (an allowlist, not a list of bad names)", () => {
    const globals = ["Buffer", "process", "require", "module", "global", "globalThis", "self", "window", "document", "navigator", "location", "TextDecoder", "TextEncoder", "crypto", "queueMicrotask", "structuredClone", "performance", "Promise", "Symbol", "console", "Error", "RegExp", "Proxy", "Reflect", "WeakRef", "atob", "escape", "unescape", "Uint8Array", "DataView", "Blob", "URL", "URLSearchParams", "Response", "Image", "frames", "top", "name", "status", "origin", "length"];
    for (const name of globals) {
      const found = messages(wrap(`  void ${name};\n  return null;`));
      expect(found.join(" | "), name).toContain(`"${name}" isn't available`);
    }
    for (const name of PURE_GLOBALS) expect(messages(wrap(`  void ${name};\n  return null;`)), name).toEqual([]);
  });

  it("the final review's attacks share a frame that passes, so each is refused for its own trick", () => {
    const frame = poc("w-value-of.tsx").replace("  const f = (1).valueOf;\n  void f;\n  return null;", "  return <p>{text(content.t)}</p>;");
    expect(frame).toContain("return <p>{text(content.t)}</p>");
    expect(messages(frame)).toEqual([]);
  });

  it("the variants' shared frame passes, so each is refused for its own trick", () => {
    const frame = poc("v-cast.tsx").replace(/^ {2}const k = 1 as number; void k;\n/m, "");
    expect(messages(frame)).toEqual([]);
  });

  it("names every way the reviewers' first attack reaches Function", () => {
    const found = messages(poc("p1.tsx")).join(" | ");
    expect(found).toContain("Type casts");
    expect(found).toContain("Inside [ ]");
    expect(found).toContain("Words in the code");
  });

  it.each([
    ["another module", 'import { x } from "./other";'],
    ["react-dom", 'import { createPortal } from "react-dom";'],
    ["useRef", 'import { useRef } from "react";'],
    ["createElement", 'import { createElement } from "react";'],
    ["a default import of react", 'import React from "react";'],
    ["a namespace import", 'import * as R from "react";'],
    ["an unknown API name", 'import { secret } from "../custom-api";'],
    ["a renamed import", 'import { formHref as f } from "../custom-api";'],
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

  it("can't be fooled by comments that look like code", () => {
    expect(messages(wrap('  // fetch("/x") window.location document.cookie\n  return <p className="card" />;'))).toEqual([]);
  });

  it("lists the code's strings for the safety words check", () => {
    expect(codeStrings('const a = "x";\nexport default function S() { return <p className="card">Hi there</p>; }')).toEqual(["x", "card", "Hi there"]);
  });

  it("lists the anchors the code links to", () => {
    expect(codeAnchors(wrap('  return <><a href="#menu" /><a href={formHref("booking")} /><a href="/x#y" /></>;', 'import { formHref, useSite } from "../custom-api";\nimport type { CustomProps, Text } from "../custom-api";'))).toEqual(["menu", "booking"]);
  });

  it("the build reads its budgets from the rules, and checks each page's scripts with its special sections", () => {
    expect(read("../scripts/custom-budget.mjs")).toContain('from "./custom-rules.ts"');
    expect(MAX_CUSTOM_CHUNK_GZIP).toBe(3_000);
    const dist = mkdtempSync(join(tmpdir(), "dist-"));
    mkdirSync(join(dist, "assets"));
    mkdirSync(join(dist, "am"));
    // Random bytes don't compress: the sizes stay what they are.
    writeFileSync(join(dist, "assets", "index-AbCd1234.js"), randomBytes(2_000));
    writeFileSync(join(dist, "assets", "custom-roast-steps-Ab-d1234.js"), randomBytes(1_500));
    const page = (preload: boolean) => `<script type="module" crossorigin src="/assets/index-AbCd1234.js"></script>${preload ? '<link rel="modulepreload" crossorigin href="/assets/custom-roast-steps-Ab-d1234.js">' : ""}`;
    writeFileSync(join(dist, "index.html"), page(true));
    writeFileSync(join(dist, "am", "index.html"), page(false));
    // A page without special sections (the order tracking page and its own preloads) isn't counted here.
    mkdirSync(join(dist, "track-order"));
    writeFileSync(join(dist, "assets", "OrderTrack-AbCd1234.js"), randomBytes(2_000));
    writeFileSync(join(dist, "track-order", "index.html"), `${page(false)}<link rel="modulepreload" crossorigin href="/assets/OrderTrack-AbCd1234.js">`);
    expect(budgetProblems(dist, { chunk: 3_000, page: 10_000 })).toEqual([]);
    expect(budgetProblems(dist, { chunk: 1_000, page: 10_000 })[0]).toContain("src/custom/roast-steps.tsx");
    // Only the page that shows the section counts it.
    const over = budgetProblems(dist, { chunk: 3_000, page: 3_000 });
    expect(over).toHaveLength(1);
    expect(over[0]).toMatch(/^\/: its scripts are \d+ bytes/);
  });

  it("the checker and the page guard allow the same wordless text", () => {
    expect(GUARD_WORDLESS.source).toBe(WORDLESS.source);
    expect(GUARD_LONG.source).toBe(LONG_NUMBER.source);
  });

  it("names exactly what src/custom-api.ts exports", () => {
    expect(new Set(Object.keys(api))).toEqual(API_EXPORTS);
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
    priceNote: say("Slowly roasted", "ቀስ ብሎ የተቆላ"),
    menu: { label: say("Our menu", "ምናሌያችን"), href: "/menu" },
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
    ["en", ["From bean to cup", "Slowly roasted", "Show all steps", "150 Birr", 'href="#booking"', 'href="/menu"', "Our menu"]],
    ["am", ["ከፍሬ እስከ ስኒ", "ቀስ ብሎ የተቆላ", "ሁሉንም ደረጃዎች አሳይ", "150 ብር", 'href="/am/menu"', "ምናሌያችን"]],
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

  it("shows its standard fallback when its code isn't there", () => {
    const other = structuredClone(site);
    const s = other.pages[0]!.sections[1] as CustomSection;
    s.id = "not-loaded";
    s.fallback = { type: "steps", heading: { en: "Our steps", am: "ደረጃዎቻችን" }, items: [{ title: { en: "Pick", am: "መልቀም" } }, { title: { en: "Roast", am: "መቁላት" } }] };
    expect(siteSchema.safeParse(other).success).toBe(true);
    const html = renderToString(<App site={other} page={other.pages[0]!} lang="am" />);
    expect(html).toContain("ደረጃዎቻችን");
    expect(html).toContain('id="not-loaded"');
  });

  it("refuses a fallback that isn't a valid standard section", () => {
    const bad = structuredClone(site);
    (bad.pages[0]!.sections[1] as unknown as { fallback: unknown }).fallback = { type: "custom", id: "x", name: "x", content: {} };
    expect(siteSchema.safeParse(bad).error?.issues.some((i) => i.path.includes("fallback"))).toBe(true);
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
  it("keeps the icons special sections draw, whatever the attribute order", () => {
    expect([...usedIcons("{}", ['<Icon className="size-6" name="star" />', '<Icon name="check" />'])].sort()).toEqual(["check", "star"]);
  });

  it("gives sites without a special section stubs for every loader function", () => {
    const real = Object.keys(customLib).sort();
    const stubbed = [...CUSTOM_STUB.matchAll(/export (?:async )?function (\w+)/g)].map((m) => m[1]).sort();
    expect(stubbed).toEqual(real);
  });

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
