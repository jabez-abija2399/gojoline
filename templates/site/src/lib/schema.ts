import { z } from "zod";
import { contrast, parseHex, readableOn } from "./color.ts";
import { text } from "./schema-parts.ts";
import { sectionSchemas } from "../sections/registry.ts";
import { missingLanguages } from "./custom-content.ts";

/** The id a section takes on the page when it has none of its own (checked for clashes). */
const DEFAULT_ANCHORS: Partial<Record<string, string>> = { reviews: "reviews", testimonials: "testimonials" };

/** Custom sections a site may have (pilot): each is code to check, build and keep up. */
export const MAX_CUSTOM_SECTIONS = 3;

/**
 * Runtime schema mirroring types.ts; the builder and `npm run check` validate site.ts with it. Each
 * section's schema lives with the rest of that section's definition in src/sections/registry.ts.
 */

/** A profile link shown under a fixed label ("Facebook"): https, on that service's own domain, nothing else. */
function socialUrl(hosts: string[]) {
  return z
    .string()
    .max(300)
    .refine((v) => {
      if (!/^https:\/\/[^\s<>"]+$/.test(v)) return false;
      try {
        const u = new URL(v);
        const host = u.hostname.toLowerCase().replace(/^(www|m|web)\./, "");
        return u.protocol === "https:" && !u.username && !u.password && hosts.includes(host);
      } catch {
        return false;
      }
    }, `Must be an https link on ${hosts.join(" or ")}`);
}

export { formFieldSchema, formSectionSchema } from "../sections/registry.ts";

const section = z.discriminatedUnion("type", sectionSchemas);

const hex = z.string().refine((v) => parseHex(v) !== null, "Colour must be a hex value like #8A4B24");

export const siteSchema = z
  .object({
    name: text,
    tagline: text.optional(),
    announcement: z.array(text).min(1).max(6).optional(),
    languages: z.array(z.enum(["en", "am"])).min(1).max(2).refine((l) => new Set(l).size === l.length, "Languages must be unique"),
    theme: z.object({ primary: hex, accent: hex, background: hex, text: hex, highlight: hex.optional(), font: z.enum(["modern", "classic", "friendly", "elegant", "grotesk", "condensed", "editorial"]), radius: z.enum(["none", "small", "medium", "large"]), style: z.enum(["warm", "editorial", "bold", "clean", "luxe", "swiss", "bento", "organic", "cinematic", "brutal", "calm", "kinetic", "grand", "avant", "precise", "monochrome", "drafting", "noir", "folio", "estate", "voyage", "museum"]).optional() }).strict(),
    business: z
      .object({
        phone: z.string().max(40).optional(),
        email: z.email().optional(),
        telegram: z.string().regex(/^@?[A-Za-z0-9_]{4,32}$/).optional(),
        whatsapp: z.string().max(40).optional(),
        address: text.optional(),
        hours: z.array(z.object({ days: text, time: text }).strict()).max(14).optional(),
        social: z.object({ facebook: socialUrl(["facebook.com", "fb.com"]).optional(), instagram: socialUrl(["instagram.com"]).optional(), tiktok: socialUrl(["tiktok.com"]).optional() }).strict().optional(),
      })
      .strict(),
    ordering: z.object({ enabled: z.boolean(), delivery: z.boolean().optional() }).strict().optional(),
    pages: z
      .array(
        z.object({
          path: z.string().regex(/^\/([a-z0-9-]+(\/[a-z0-9-]+)*)?$/, 'Page path must be "/" or like "/menu"'),
          title: text,
          nav: text.optional(),
          description: text.optional(),
          sections: z.array(section).min(1).max(30),
        }).strict(),
      )
      .min(1)
      .max(12),
    meta: z.object({ url: z.string().optional(), siteId: z.string().optional(), dataApiUrl: z.string().optional(), reportUrl: z.string().optional(), badge: z.boolean().optional() }).strict().optional(),
  })
  .strict()
  .superRefine((site, ctx) => {
    const paths = site.pages.map((p) => p.path);
    if (!paths.includes("/")) ctx.addIssue({ code: "custom", message: 'There must be a home page with path "/"', path: ["pages"] });
    if (new Set(paths).size !== paths.length) ctx.addIssue({ code: "custom", message: "Page paths must be unique", path: ["pages"] });
    if (site.ordering?.enabled && !site.business.telegram && !site.business.whatsapp) {
      ctx.addIssue({ code: "custom", message: "ordering needs business.telegram or business.whatsapp to send orders to", path: ["ordering"] });
    }
    const formIds = site.pages.flatMap((p) => p.sections.flatMap((s) => (s.type === "form" ? [s.id] : [])));
    // The basket's orders are kept under this id (src/components/Order.tsx): a form can't take it.
    if (formIds.includes("web-order")) ctx.addIssue({ code: "custom", message: 'Form id "web-order" is reserved for orders from the basket', path: ["pages"] });
    if (new Set(formIds).size !== formIds.length) ctx.addIssue({ code: "custom", message: "Form ids must be unique across the site", path: ["pages"] });
    // A posts section showing another page's posts: that page must have its own posts written out.
    for (const p of site.pages) for (const sec of p.sections) {
      if (sec.type !== "posts" || !sec.from) continue;
      const source = site.pages.find((q) => q.path === sec.from)?.sections.find((x) => x.type === "posts" && x.items);
      if (!source) ctx.addIssue({ code: "custom", message: `posts from ${sec.from}: that page has no posts section with items`, path: ["pages"] });
    }
    // Each card page has its own address: unique, and never the same as a page's.
    const details = site.pages.flatMap((p) => p.sections.flatMap((sec) => (sec.type === "cards" ? sec.items.flatMap((it) => (it.detail ? [{ page: p.path, slug: it.detail.slug, layout: sec.layout }] : [])) : [])));
    const slugs = details.map((d) => d.slug);
    if (new Set(slugs).size !== slugs.length) ctx.addIssue({ code: "custom", message: "Card detail slugs must be unique across the site", path: ["pages"] });
    // Each page is built in every language: a handful per site, not thousands.
    if (details.length > 48) ctx.addIssue({ code: "custom", message: "At most 48 cards can have a page of their own", path: ["pages"] });
    for (const d of details) {
      const at = d.page === "/" ? `/${d.slug}` : `${d.page}/${d.slug}`;
      if (paths.includes(at)) ctx.addIssue({ code: "custom", message: `Card detail ${at} has the same address as a page`, path: ["pages"] });
      // "/am" is the Amharic home; "/stock", "/images"... hold the site's files.
      if (site.languages.some((l) => at === `/${l}` || at.startsWith(`/${l}/`)) || /^\/(assets|images|stock|fonts)(\/|$)/.test(at)) {
        ctx.addIssue({ code: "custom", message: `Card detail ${at} clashes with a language or the site's files: choose another slug`, path: ["pages"] });
      }
      if (d.layout === "pricing") ctx.addIssue({ code: "custom", message: "Plans (pricing layout) have no detail pages", path: ["pages"] });
    }
    // Custom sections: one code file each (its id), and their words in every language of the site.
    const customIds: string[] = [];
    site.pages.forEach((p, pi) =>
      p.sections.forEach((sec, si) => {
        if (sec.type !== "custom") return;
        customIds.push(sec.id);
        for (const m of missingLanguages(sec.content, site.languages)) ctx.addIssue({ code: "custom", message: m.message, path: ["pages", pi, "sections", si, "content", ...m.path] });
      }),
    );
    if (new Set(customIds).size !== customIds.length) ctx.addIssue({ code: "custom", message: "Custom section ids must be unique across the site", path: ["pages"] });
    // A section's id is its anchor on the page (#reviews): two the same and links and screen readers land on the wrong one.
    site.pages.forEach((p, pi) => {
      const seen = new Map<string, string>();
      for (const sec of p.sections) {
        const own = "id" in sec && typeof sec.id === "string" ? sec.id : undefined;
        const anchor = own ?? DEFAULT_ANCHORS[sec.type];
        if (!anchor) continue;
        const other = seen.get(anchor);
        if (other) ctx.addIssue({ code: "custom", message: `Page ${p.path}: the ${other} and ${sec.type} sections both have the id "${anchor}". Give one of them another id (a ${sec.type} section without an id takes "${DEFAULT_ANCHORS[sec.type] ?? anchor}")`, path: ["pages", pi, "sections"] });
        else seen.set(anchor, sec.type);
      }
    });
    if (customIds.length > MAX_CUSTOM_SECTIONS) ctx.addIssue({ code: "custom", message: `At most ${MAX_CUSTOM_SECTIONS} custom sections per site`, path: ["pages"] });
    for (const p of paths) {
      if (site.languages.some((l) => p === `/${l}` || p.startsWith(`/${l}/`))) {
        ctx.addIssue({ code: "custom", message: `Page path ${p} clashes with a language prefix`, path: ["pages"] });
      }
    }
  });

/** Contrast problems a visitor would notice. Returned as readable messages for the agent. */
export function themeWarnings(theme: { primary: string; accent: string; background: string; text: string; highlight?: string; style?: string }): string[] {
  const out: string[] = [];
  const check = (a: string, b: string, label: string, min = 4.5) => {
    const ratio = contrast(a, b);
    if (ratio < min) out.push(`${label} contrast is ${ratio.toFixed(2)}:1, needs ${min}:1`);
  };
  check(theme.text, theme.background, "theme.text on theme.background");
  check(theme.text, "#ffffff", "theme.text on white cards");
  // Buttons use white or near-black text automatically; links use primary on the background.
  check(theme.primary, theme.background, "theme.primary (links, icons) on theme.background", 3);
  // The accent fills the footer and banners; their text is white or near-black, whichever reads best.
  check(readableOn(theme.accent), theme.accent, "text on theme.accent (footer, banners)");
  // The highlight fills tags and tiles that carry text.
  if (theme.highlight) check(readableOn(theme.highlight), theme.highlight, "text on theme.highlight (tags, tiles)");
  // These styles set small labels and section numbers in the primary colour: it must read as text.
  if (theme.style && ["luxe", "swiss", "grand", "avant", "precise", "museum"].includes(theme.style)) {
    check(theme.primary, theme.background, `theme.primary as small text on theme.background (${theme.style})`);
    check(theme.primary, "#ffffff", `theme.primary as small text on white (${theme.style})`);
  }
  return out;
}
