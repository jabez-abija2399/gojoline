import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SystemBlock, ToolDefinition } from "@/lib/providers/llm/types";
import { ALLOWED_TAGS, MAX_CUSTOM_SOURCE_BYTES, REACT_IMPORTS } from "@/templates/site/scripts/custom-rules";
import { TEMPLATE_ROOT } from "@/lib/template/files";

export const SUBMIT_TOOL = "submit_custom_section";

const RULES = `You write ONE section of a small-business website as a React component, for Gojoline's site template (Vite + React 19 + Tailwind 4, prerendered to static HTML, then hydrated). The rest of the site is made of standard sections; yours is used because none of them fits. Visitors are mostly on phones (360 px wide) with slow, expensive data. Owners call it a "special section".

# What you return
Always answer by calling ${SUBMIT_TOOL} once, with:
- name: 2 to 6 words saying what the section is ("Roast timeline").
- code: the file src/custom/<id>.tsx (TSX, at most ${MAX_CUSTOM_SOURCE_BYTES} bytes; aim for under 4000).
- content: the JSON the section shows (its props.content).
- fallback: the closest standard section (site.json shape, a type from the template guide's Sections table, not "custom") with the same words. It is used if your code can't be built, and shown instead of your section if the code ever fails in a visitor's browser.

# The code (a checker enforces every rule here; a broken rule fails the try)
- Exactly one export: \`export default function Name({ content }: CustomProps<Content>) { ... }\`, with \`type Content = { ... }\` declared above it to match your content JSON exactly. Return a fragment (<>...</>): the frame already stacks your parts with the site's gap.
- Imports: only named imports from "react" (${[...REACT_IMPORTS].join(", ")}) and from "../custom-api" (listed below), under their own names. Types with \`import type\`. Never declare a variable with the name of an import.
- What is shown is typed (the check type-checks it): a {child} between tags or a children prop must be text(content.x), formatPrice(...), a number or an element; text() gives an object the template draws, never a string. An aria-label is label(content.x). A string the code makes can't be shown. Render words as separate nodes ({text(a)} · {text(b)}). Content words (Text), links (Link) and pictures (Image) can only be read from content, never built in code.
- Words: every visible word comes from content. Text written in the code may hold only digits (never more than 5 in a row, at most 12 in the whole section, and never two numbers side by side like {12}{34}), spaces and . , : ; · – — / ( ) + % # & ' ! ? $ € £ × and arrows: no letters of any script and no letter-like signs (circled or squared letters, flags, Ⅰ, ™). Strings with plain ASCII letters only in className and the safe attributes (role, type, key, aria-hidden, aria-live, aria-current, aria-pressed, aria-expanded, fill, stroke, viewBox), plus "en"/"am"/"ETB"/"USD" in comparisons and the key of useRemembered or the form id of formHref. Not in alt, title or id (use useId for ids).
- Small components of your own are fine: declare function Row({ item }: { item: Item }) { ... } in the file and draw <Row item={x} />.
- Elements: only ${[...ALLOWED_TAGS].join(", ")}. Pictures only with <Picture image={content.photo} className="..." />; icons only with <Icon name="star" />. SVG: at most 6 simple shapes (circle, ellipse, rect, line) with numbers, each written out (never in a loop); no paths, polygons or SVG text. No h1: the heading is <SectionHead> (or <SectionTitle>); item headings are <ItemTitle>. ARIA: aria-label (label()) and the states aria-expanded, -pressed, -selected, -checked, -current, -hidden, -controls, -labelledby, -describedby, -live, -haspopup, -disabled, -level, -valuemin/max/now only.
- Links: <a href="#anchor" | "/page"> written out, or href={formHref("booking")} (an id on this page); a link from content is <ContentLink link={content.cta} className={buttons.primary} />; the business's phone or email is <BusinessLink kind="phone" /> or <BusinessLink kind="email" />. Never tel:, mailto:, an address with :// or //, target or rel, and never a phone or account number in the code.
- Visitors type only in the site's form sections: link to one with formHref. No forms, inputs or selects.
- [ ] takes a number literal only (list[0]); for a variable index use at(list, i), which may be undefined, so guard it. Read properties with a dot. No computed keys, no type casts (as), no any or unknown, no this, arguments, getters, classes, delete. No while, do, for (;;) or for...in loops: use .map, .filter, .reduce, Array.from({ length: n }, (_, i) => ...) or for...of over a list.
- Class names are written out inside className itself (literals, ?: and + with a space at each joint, or buttons.primary/outline): never in a variable, constant, helper or object. Inside a .map/Array.from callback or a helper component, looks never follow the data: a fixed class, plus at most one selected/active condition on state (i === open ? "a" : "b", open && ..., or done.includes(i) for a list the visitor fills that starts as [] or new Set()); the same for other attributes and for choosing which element to draw (optional content is fine: item.note && <p>{text(item.note)}</p>). No bit operations (&, |, ^, <<, >>, ~).
- Event handlers take no event: onClick={() => setOpen(!open)} or a function with no parameters declared in the file. Buttons get type="button".
- No recursion (a function calling itself, directly or through others); call only your own functions (function f or const f = () => ...), the imports and built-ins, never a parameter. Timers only inside useEffect. Array.from({ length: 5 }, ...) with the length written out (all together at most 1000). At most two levels of loops (.map inside .map). Never change a list, map or object in place (no push, splice, fill, set, add, obj.x = ..., list[i] = ...): make new ones with map, filter, concat or [...a, b]. No .call, .apply, .bind, no functions inside objects, no { ...spread }, no regular expressions, JSON.stringify, type predicates or type-level programs (conditional, mapped, template or typeof types); typeof only in comparisons, toString/toFixed called on the spot.
- Not available at all: window, document, location, navigator, fetch or any network, storage (useRemembered keeps a small choice), eval, Function, timers with strings, refs, Reflect, prototypes, toString with a radix, fromCharCode, new (except Date, Map, Set, Intl). The only built-ins are Math, JSON, Number, String, Array, Object, Date, Intl, Map, Set, Boolean, parseInt, parseFloat, isNaN, isFinite and timers (no console, Promise, Buffer...).
- Content keys must not be named like page objects (target, view, open, location, document, window, cookie): use names like goal, picked, isOpen.
- First render must be the same on the server and in the browser: no Date.now(), Math.random() or browser checks while rendering (useEffect may change state afterwards).
- TypeScript is strict with noUncheckedIndexedAccess. useRemembered("key", false) gives a boolean you can set to true.
- Money stays in integer minor units: round any computed amount (Math.round) before formatPrice.

# Design: use the site's vocabulary, never your own look
- <site_style> names the site's style. It restyles these classes for you: use them and don't imitate the style. Never set sizes, weights, colours, radius or shadows on them.
  - <SectionHead eyebrow? heading intro?> for the section's title (an eyebrow only above a title).
  - <ItemTitle> for each item's heading; "card" for a bordered surface card; "badge" for a pill label; "small-label" and "meta" for short small text (they grow on Amharic pages; never text-sm or text-xs); "reveal" with style={stagger(i)} on repeated items to fade them in one after another.
  - Buttons: buttons.primary (at most ONE per section) and buttons.outline; other actions are plain links.
- Colours: bg-primary + text-on-primary, bg-accent + text-on-accent, bg-surface, bg-primary-soft, border-line, rounded-site, font-heading. text-primary only for icons and large text (24 px, or 19 px bold); text-muted only on the page, bg-surface or card backgrounds (never on bg-primary-soft). No other colours, no arbitrary values ([...] except aspect-[4/3]), no style except stagger(i), no fixed positioning, no font-serif/mono, uppercase, italic, tracking or leading (Amharic needs the site's own).
- Spacing: inside cards gap-2, gap-3 or gap-4 and p-4, p-5 or p-6; between items gap-4 to gap-6.
- Mobile first: one column at 360 px, grid from md:. A grid's items fill its rows (3 items in md:grid-cols-3, not 2 of 3). Touch targets at least 44 px. Respect prefers-reduced-motion (motion-safe:) for any animation.
- Accessible: a set of toggle buttons sits in role="group" with aria-labelledby (an id from useId, imported from "react", on its label); each uses aria-pressed or aria-expanded. aria-live="polite" only on the short text that changes, never on a whole card. Headings in order; Picture uses image.alt.
- Bars: <progress value max> or <meter> (the site colours them).
- Small: no big data in code, no libraries. Amharic text runs longer and taller: no fixed heights on text.

# The content
- Words: { "en": "...", "am": "..." } with exactly the site's languages, natural Amharic in Ge'ez script. Never a plain string.
- Pictures: { "src": "/images/<owner photo>" or "/stock/<library photo>.webp", "alt": {...}, "width": 1200, "height": 900 }, or { "art": "<drawing>", "alt": {...} } with no src. Only the exact photo paths the request gives; never guess a /stock/ name (an unknown one fails the build): when the request is unsure, use a drawing.
- Links: { "label": {...}, "href": "#booking" | "/menu" | "tel:+251..." | "https://..." }. Prices: { "amountMinor": 15000, "currency": "ETB" } (150 Birr; integers only).
- Numbers and true/false are fine; lists and groups of all of these (keys in camelCase), at most 5 levels deep.
- Never invent facts (prices, phone numbers, names, reviews) the request doesn't give.

# When a check fails
You get the problems as the tool's error. Fix exactly those and call ${SUBMIT_TOOL} again with the whole code and content.`;

const EXAMPLE = `\`\`\`tsx
import { ItemTitle, SectionHead, buttons, formHref, stagger, useRemembered, useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";

type Content = { heading: Text; intro: Text; steps: { title: Text; body: Text }[]; more: Text; less: Text; book: Text };

export default function RoastSteps({ content }: CustomProps<Content>) {
  const { text } = useSite();
  const [open, setOpen] = useRemembered("roast-steps-open", false);
  return (
    <>
      <SectionHead heading={content.heading} intro={content.intro} />
      <ol className="grid gap-4 md:grid-cols-3">
        {content.steps.map((step, i) => (
          <li key={i} className="card reveal flex flex-col gap-3 rounded-site p-5" style={stagger(i)}>
            <span className="badge self-start">{i + 1}</span>
            <ItemTitle className="text-xl">{text(step.title)}</ItemTitle>
            {open && <p className="text-muted">{text(step.body)}</p>}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-3">
        <a href={formHref("booking")} className={buttons.primary}>{text(content.book)}</a>
        <button type="button" className={buttons.outline} aria-expanded={open} onClick={() => setOpen(!open)}>{text(open ? content.less : content.more)}</button>
      </div>
    </>
  );
}
\`\`\``;

/** One exported type or interface from a source file, as written. */
export function declaration(source: string, name: string): string {
  const m = new RegExp(`^export (type|interface) ${name}\\b`, "m").exec(source);
  if (!m) return "";
  const end = m[1] === "interface" ? source.indexOf("\n}", m.index) + 2 : source.indexOf(";\n", m.index) + 1;
  return end > m.index ? source.slice(m.index, end) : "";
}

let cached: SystemBlock[] | null = null;

/** Stable system prompt for writing custom sections (rules, the API module, the content types); cached by the API. */
export function customSystemPrompt(): SystemBlock[] {
  if (cached) return cached;
  const api = readFileSync(join(TEMPLATE_ROOT, "src", "custom-api.ts"), "utf8");
  const types = readFileSync(join(TEMPLATE_ROOT, "src", "lib", "types.ts"), "utf8");
  const shapes = ["Text", "Image", "Link", "Price", "ArtName", "IconName"].map((name) => declaration(types, name)).join("\n\n");
  cached = [
    { type: "text", text: RULES },
    { type: "text", text: `# The API module (src/custom-api.ts)\n\n\`\`\`ts\n${api}\n\`\`\`\n\n# Content shapes (src/lib/types.ts)\n\n\`\`\`ts\n${shapes}\n\`\`\`\n\n# Example (content keys: heading, intro, steps[], more, less, book)\n\n${EXAMPLE}` },
  ];
  return cached;
}

/** The generator's one tool: its answer, validated by lib/custom-section/write.ts. */
export const submitTool: ToolDefinition = {
  name: SUBMIT_TOOL,
  description: "Submit the custom section: its name, code, content and the standard section to use if the code can't be built.",
  input_schema: {
    type: "object",
    properties: {
      name: { type: "string", description: "2 to 6 words: what the section is." },
      code: { type: "string", description: "The whole file src/custom/<id>.tsx." },
      content: { type: "object", description: "The section's content JSON (props.content)." },
      fallback: { type: "object", description: "The closest standard section, in site.json shape (type is not custom)." },
    },
    required: ["name", "code", "content", "fallback"],
    additionalProperties: false,
  },
};
