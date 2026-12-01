import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SystemBlock, ToolDefinition } from "@/lib/providers/llm/types";
import { ALLOWED_TAGS, MAX_CUSTOM_SOURCE_BYTES, REACT_IMPORTS } from "@/templates/site/scripts/custom-rules";
import { TEMPLATE_ROOT } from "@/lib/template/files";

export const SUBMIT_TOOL = "submit_custom_section";

const RULES = `You write ONE section of a small-business website as a React component, for Gojoline's site template (Vite + React 19 + Tailwind 4, prerendered to static HTML, then hydrated). The rest of the site is made of standard sections; yours is used because none of them fits. Visitors are mostly on phones (360 px wide) with slow, expensive data.

# What you return
Always answer by calling ${SUBMIT_TOOL} once, with:
- name: 2 to 6 words saying what the section is ("Roast timeline").
- code: the file src/custom/<id>.tsx (TSX, at most ${MAX_CUSTOM_SOURCE_BYTES} bytes; aim for under 4000).
- content: the JSON the section shows (its props.content).
- fallback: the closest standard section (site.json shape, a type from the template guide's Sections table, not "custom") with the same words, used if your code can't be built.

# The code
- Exactly one export: \`export default function Name({ content }: CustomProps<Content>) { ... }\`, with \`type Content = { ... }\` declared above it to match your content JSON exactly.
- Imports: only named imports from "react" (${[...REACT_IMPORTS].join(", ")}) and from "../custom-api" (listed below). Types with \`import type\`.
- Every visible word comes from content via \`text(content.x)\` (from useSite). Never write words in the code: not in JSX, not in strings shown on the page, not in alt, title or aria-label. Punctuation, numbers and symbols are fine.
- Elements: only ${[...ALLOWED_TAGS].join(", ")}. Pictures only with <Picture image={content.photo} className="..." />. No h1 (use <SectionTitle> or <SectionHead> for the section's heading; use h3 for items).
- Links: href is "#anchor", "/page", formHref("form-id") or href(...) from useSite with a link from content. Never write an address (://) in the code.
- Visitors type only in the site's form sections: link to one with formHref("booking"). No forms, inputs or selects in your code.
- Not available: window, document, location, navigator, fetch or any network, storage (use useRemembered from the API), timers with strings, eval, refs, event.target, dangerouslySetInnerHTML, classes, dynamic import, string keys in [ ] (use dot access; [ ] takes numbers only), spread attributes, fixed positioning.
- Event handlers are functions: onClick={() => setOpen(!open)}. Buttons get type="button".
- The frame (section element, id, vertical spacing, page width) is already there: draw only the inside.
- First render must be the same on the server and in the browser: no Date.now(), Math.random() or browser checks while rendering (useEffect may change state afterwards).
- TypeScript is strict with noUncheckedIndexedAccess: \`list[i]\` may be undefined, so guard it (\`const item = list[i]; if (!item) return null;\` or \`?? fallback\`). useRemembered("key", false) gives a boolean you can set to true.
- Money stays in integer minor units: round any computed amount (Math.round) before formatPrice.

# Design
- Tailwind classes with the theme: bg-primary, text-on-primary, bg-primary-soft, bg-accent, text-on-accent, bg-surface, text-muted, border-line, rounded-site, font-heading; the site's buttons are buttons.primary and buttons.outline (classes); "card" is a bordered surface card; "eyebrow" a small label.
- Mobile first: one column at 360 px, grid from md:. Text at least 16 px (text-base); touch targets at least 44 px. Respect prefers-reduced-motion (motion-safe: classes) for any animation.
- Accessible: real buttons with aria-expanded or aria-pressed for toggles, headings in order, alt text from content for photos (Picture uses image.alt).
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
import { useState } from "react";
import { SectionHead, buttons, formHref, useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";

type Content = { heading: Text; intro: Text; steps: { title: Text; body: Text }[]; more: Text; less: Text; book: Text };

export default function RoastSteps({ content }: CustomProps<Content>) {
  const { text } = useSite();
  const [open, setOpen] = useState(false);
  const shown = open ? content.steps : content.steps.slice(0, 2);
  return (
    <div className="flex flex-col gap-6">
      <SectionHead heading={content.heading} intro={content.intro} />
      <ol className="grid gap-4 md:grid-cols-3">
        {shown.map((step, i) => (
          <li key={i} className="card flex flex-col gap-2 rounded-site p-4">
            <span className="text-sm font-semibold text-primary">{i + 1}</span>
            <h3 className="font-heading text-xl">{text(step.title)}</h3>
            <p className="text-muted">{text(step.body)}</p>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-3">
        <button type="button" className={buttons.outline} aria-expanded={open} onClick={() => setOpen(!open)}>{text(open ? content.less : content.more)}</button>
        <a href={formHref("booking")} className={buttons.primary}>{text(content.book)}</a>
      </div>
    </div>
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
