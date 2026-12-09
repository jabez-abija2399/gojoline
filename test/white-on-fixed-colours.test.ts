import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * In dark mode `white` is the panel colour (app/globals.css), so `bg-white` cards turn dark and
 * `text-white` on ink (which turns light) stays readable: the brand colours flip together. A colour
 * that does NOT flip (a hex value, black, a gradient or photo, the phone frame, the scrim) must not
 * carry `text-white`, or its text turns dark on dark. Use the `text-on-fixed` token there.
 *
 * Checks each quoted class string on its own: keep fixed-colour classes in one string (as the
 * network badges in components/admin/post-connections.tsx do), not joined from several.
 */
const FIXED_BG = /\b(?:bg-(?:\[(?:#|linear-gradient|radial-gradient|rgb|url\()|black\b|device\b|scrim\b|\[var\(--gojo-(?:device|scrim)\))|from-\[#)/;
const HEX_WHITE = /\btext-\[#(?:fff|ffffff)\]/i;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [path] : [];
  });
}

function classStrings(): { where: string; cls: string }[] {
  const out: { where: string; cls: string }[] = [];
  for (const file of [...files("components"), ...files("app")]) {
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        for (const m of line.matchAll(/(["`])((?:(?!\1).)*)\1/g)) out.push({ where: `${file}:${i + 1}`, cls: m[2] ?? "" });
      });
  }
  return out;
}

describe("white on colours that don't change with dark mode", () => {
  const strings = classStrings();

  it("no class string pairs text-white with a fixed background", () => {
    const found = strings.filter(({ cls }) => /\btext-white\b/.test(cls) && FIXED_BG.test(cls)).map(({ where, cls }) => `${where}: ${cls.slice(0, 120)}`);
    expect(found).toEqual([]);
  });

  it("fixed white text uses the text-on-fixed token, not a hex value", () => {
    const found = strings.filter(({ cls }) => HEX_WHITE.test(cls)).map(({ where }) => where);
    expect(found).toEqual([]);
  });
});
