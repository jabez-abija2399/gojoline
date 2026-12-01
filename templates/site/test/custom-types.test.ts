import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { customTypeProblems } from "../scripts/custom-types";

const sample = readFileSync(new URL("./fixtures/custom-sample.tsx", import.meta.url), "utf8").replaceAll('"../../src/custom-api"', '"../custom-api"');
const wrap = (body: string, extraType = "") =>
  `import { useState } from "react";\nimport { ContentLink, Picture, formatPrice, useSite } from "../custom-api";\nimport type { CustomProps, Image, Link, Text } from "../custom-api";\ntype Content = { t: Text; cta: Link; photo: Image; n: number${extraType} };\nexport default function S({ content }: CustomProps<Content>) {\n  const { text, label, lang } = useSite();\n  void label;\n  const [x] = useState(0);\n  void x; void ContentLink; void Picture; void formatPrice; void lang;\n${body}\n}\n`;
const problems = (body: string) => customTypeProblems(wrap(body)).map((p) => p.message).join(" | ");

describe("typed outputs of special sections", () => {
  it("passes the sample section", () => {
    expect(customTypeProblems(sample)).toEqual([]);
  });

  it.each([
    ["content words", "  return <p>{text(content.t)}</p>;"],
    ["numbers and prices", "  return <p>{content.n * 2}{formatPrice({ amountMinor: 100, currency: \"ETB\" }, lang)}</p>;"],
    ["a content link and picture", "  return <div><ContentLink link={content.cta} /><Picture image={content.photo} /></div>;"],
    ["lists of elements", "  return <ul>{[1, 2].map((i) => <li key={i}>{i}</li>)}</ul>;"],
    ["an aria-label from content", '  return <button type="button" aria-label={label(content.t)} />;'],
  ])("accepts %s", (_n, body) => {
    expect(customTypeProblems(wrap(body))).toEqual([]);
  });

  it.each([
    ["a string the code made", "  const w = (35).toFixed(0);\n  return <p>{w}</p>;", "not content"],
    ["a word made from numbers", "  const w = [36].map(String)[0];\n  return <p>{w}</p>;", "not content"],
    ["a content string read directly", "  return <p>{content.t.en}</p>;", "not content"],
    ["a content string changed", "  return <p>{text(content.t).toUpperCase()}</p>;", "toUpperCase"],
    ["joined words", '  return <p>{text(content.t) + " "}</p>;', "not content"],
    ["an aria-label the code made", '  const w = "";\n  return <button type="button" aria-label={w} />;', "ContentLabel"],
    ["a Text built in code", "  const t = { en: \"\" };\n  return <p>{text(t)}</p>;", "words"],
    ["a link built in code", '  const l = { label: content.t, href: "" };\n  return <ContentLink link={l} />;', "linkBrand"],
    ["a picture built in code", "  const i = { alt: content.t };\n  return <Picture image={i} />;", "imageBrand"],
    ["String() of a non-number", "  return <p>{String(content.t).length}</p>;", "String(...) takes only a number"],
    ["an object in a template", "  const s = `${content.t}`;\n  return <p>{s.length}</p>;", "Inside ${...}"],
    ["a page object", "  return <p>{document.title}</p>;", "Cannot find name"],
  ])("refuses %s", (_n, body, expected) => {
    expect(problems(body)).toContain(expected);
  });
});
