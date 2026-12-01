import { image, link, price, text } from "./schema-parts.ts";
import type { Lang, Text } from "./types.ts";

/**
 * A custom section's content (types.ts CustomSection): every word it shows, as { en, am }, and
 * its pictures, links and prices, in the same shapes the other sections use (so the same checks
 * apply). Numbers and on/off switches are allowed; plain strings are not, so no word can skip
 * a language. Imported by Node directly, so imports carry their `.ts` extension.
 */

export interface ContentProblem {
  path: (string | number)[];
  message: string;
}

/** Most a section's content may be, as JSON (characters). */
export const MAX_CUSTOM_CONTENT_CHARS = 12_000;
const MAX_DEPTH = 5;
const MAX_ITEMS = 40;
const MAX_KEYS = 30;
const KEY = /^[a-zA-Z][a-zA-Z0-9]{0,39}$/;

type Kind = "text" | "image" | "link" | "price" | "group";

/** What an object in content is, by its keys: the same shapes as the rest of site.json. */
function kindOf(o: Record<string, unknown>): Kind {
  const keys = Object.keys(o);
  if (keys.length > 0 && keys.every((k) => k === "en" || k === "am")) return "text";
  if ("alt" in o && keys.every((k) => ["src", "art", "alt", "width", "height"].includes(k))) return "image";
  if ("href" in o && keys.every((k) => k === "label" || k === "href")) return "link";
  if ("amountMinor" in o && keys.every((k) => k === "amountMinor" || k === "currency")) return "price";
  return "group";
}

const SHAPES = { text, image, link, price } as const;

/** Problems with a custom section's content; empty when it is fine. */
export function checkCustomContent(content: unknown): ContentProblem[] {
  const problems: ContentProblem[] = [];
  if (!content || typeof content !== "object" || Array.isArray(content)) return [{ path: [], message: "content must be an object" }];
  if (JSON.stringify(content).length > MAX_CUSTOM_CONTENT_CHARS) return [{ path: [], message: `content is longer than ${MAX_CUSTOM_CONTENT_CHARS} characters; keep the section short` }];
  const walk = (v: unknown, path: (string | number)[], depth: number) => {
    if (depth > MAX_DEPTH) return problems.push({ path, message: `nested more than ${MAX_DEPTH} levels` });
    if (typeof v === "boolean") return;
    if (typeof v === "number") {
      if (!Number.isFinite(v)) problems.push({ path, message: "numbers must be finite" });
      return;
    }
    if (typeof v === "string") return problems.push({ path, message: 'words must be { "en": "...", "am": "..." }, never a plain string, so every language works' });
    if (v === null || typeof v !== "object") return problems.push({ path, message: "only words, pictures, links, prices, numbers, true/false, lists and groups are allowed" });
    if (Array.isArray(v)) {
      if (v.length > MAX_ITEMS) problems.push({ path, message: `at most ${MAX_ITEMS} items` });
      v.forEach((x, i) => walk(x, [...path, i], depth + 1));
      return;
    }
    const o = v as Record<string, unknown>;
    const kind = kindOf(o);
    if (kind !== "group") {
      const parsed = SHAPES[kind].safeParse(o);
      if (!parsed.success) for (const issue of parsed.error.issues) problems.push({ path: [...path, ...(issue.path as (string | number)[])], message: issue.message });
      return;
    }
    const keys = Object.keys(o);
    if (keys.length > MAX_KEYS) problems.push({ path, message: `at most ${MAX_KEYS} keys` });
    for (const k of keys) {
      if (!KEY.test(k)) problems.push({ path: [...path, k], message: "keys are letters and digits, starting with a letter (camelCase)" });
      else walk(o[k], [...path, k], depth + 1);
    }
  };
  for (const [k, v] of Object.entries(content)) {
    if (!KEY.test(k)) problems.push({ path: [k], message: "keys are letters and digits, starting with a letter (camelCase)" });
    else walk(v, [k], 1);
  }
  return problems;
}

/** Every word in content with where it is (pictures' alt text and links' labels included). */
export function customTexts(content: unknown, path: (string | number)[] = []): { path: (string | number)[]; text: Text }[] {
  if (Array.isArray(content)) return content.flatMap((v, i) => customTexts(v, [...path, i]));
  if (!content || typeof content !== "object") return [];
  const o = content as Record<string, unknown>;
  if (kindOf(o) === "text") return [{ path, text: o as Text }];
  return Object.entries(o).flatMap(([k, v]) => customTexts(v, [...path, k]));
}

/** Words missing a language the site has: custom code shows content in each, so each must be there. */
export function missingLanguages(content: unknown, languages: Lang[]): ContentProblem[] {
  return customTexts(content).flatMap(({ path, text }) =>
    languages.filter((l) => !(text[l] ?? "").trim()).map((l) => ({ path: [...path, l], message: `missing the ${l === "am" ? "Amharic" : "English"} words (the site shows this language)` })),
  );
}
