import { z } from "zod";
import { contrast, parseHex, readableOn } from "./color.ts";

/** Runtime schema mirroring types.ts; the builder and `npm run check` validate site.ts with it. */
const text = z
  .object({ en: z.string().max(4000).optional(), am: z.string().max(4000).optional() })
  .strict()
  .refine((v) => (v.en ?? v.am ?? "").trim().length > 0, "Text needs at least one language");

const safeHref = z
  .string()
  .max(500)
  .refine(
    (h) => /^(#[\w-]*|\/[\w\-/#]*|tel:\+?[\d\s-]+|mailto:[^\s<>"]+|https:\/\/[^\s<>"]+)$/.test(h),
    "Links must be #anchor, /path, tel:, mailto: or https://",
  );

const image = z
  .object({
    src: z
      .string()
      .max(500)
      .refine((s) => /^(\/[\w\-/.]+|https:\/\/[^\s<>"]+)$/.test(s), "Image src must be /path or https URL")
      .optional(),
    art: z.enum(["coffee", "food", "hotel", "room", "clinic", "school", "fashion", "shopping", "church", "mosque", "event", "people", "home", "mountains", "portrait", "work", "dashboard", "mobile", "chart"]).optional(),
    alt: text,
    width: z.number().int().positive().max(4000).optional(),
    height: z.number().int().positive().max(4000).optional(),
  })
  .strict();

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

const link = z.object({ label: text, href: safeHref }).strict();

/** A card's own page (types.ts CardDetail). */
const cardDetail = z
  .object({
    slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug: lowercase words joined by hyphens").max(60),
    intro: text.optional(),
    facts: z.array(z.object({ label: text, value: text }).strict()).max(6).optional(),
    blocks: z.array(z.object({ heading: text.optional(), body: text, image: image.optional() }).strict()).min(1).max(6).optional(),
    results: z.array(z.object({ value: text, label: text }).strict()).min(2).max(4).optional(),
    quote: z.object({ text, name: text.optional(), role: text.optional() }).strict().optional(),
    photos: z.array(image).max(12).optional(),
    link: link.optional(),
  })
  .strict();

const fact = z.object({ value: text, label: text }).strict();
const price = z.object({ amountMinor: z.number().int().nonnegative().max(1_000_000_000_000), currency: z.enum(["ETB", "USD"]) }).strict();
// Names the page itself uses are reserved.
const id = z
  .string()
  .regex(/^[a-z][a-z0-9-]{0,40}$/)
  .refine((v) => !["root", "main", "site-data"].includes(v), "This id is used by the page itself; choose another")
  .optional();
const icon = z.enum(["coffee", "utensils", "bed", "stethoscope", "school", "shopping-bag", "church", "calendar", "heart", "home", "map", "scissors", "car", "star", "phone", "check", "wifi", "clock", "users", "shield", "leaf", "award", "globe", "briefcase", "camera", "music", "book", "sparkles", "truck", "key", "building", "sun", "plane", "moon", "droplet", "mail", "message", "baby", "palette", "wrench", "chart", "graduation", "pill", "flask", "mountain", "tree", "gift", "ruler", "bath", "pin", "laptop", "handshake", "mic", "flower", "dumbbell", "bus"]);

export const formFieldSchema = z
  .object({
    name: z.string().regex(/^[a-z][a-z0-9_]{0,30}$/, "Field name: lowercase letters, numbers, underscores"),
    label: text,
    type: z.enum(["text", "email", "tel", "date", "time", "number", "select", "textarea"]),
    required: z.boolean().optional(),
    options: z.array(text).min(1).max(30).optional(),
  })
  .strict()
  .refine((f) => f.type !== "select" || (f.options?.length ?? 0) > 0, "A select field needs options");

export const formSectionSchema = z
  .object({
    type: z.literal("form"),
    id: z.string().regex(/^[a-z][a-z0-9-]{1,40}$/, "Form id: lowercase letters, numbers, dashes"),
    kind: z.enum(["contact", "booking", "order", "registration"]),
    eyebrow: text.optional(),
    heading: text,
    intro: text.optional(),
    fields: z.array(formFieldSchema).min(1).max(15).refine((f) => new Set(f.map((x) => x.name)).size === f.length, "Field names must be unique"),
    submitLabel: text,
    successMessage: text,
  })
  .strict();

const section = z.discriminatedUnion("type", [
  z.object({ type: z.literal("hero"), id, variant: z.enum(["split", "centered", "banner", "immersive", "portrait", "poster", "bento"]).optional(), eyebrow: text.optional(), heading: text, subheading: text.optional(), image: image.optional(), primaryAction: link.optional(), secondaryAction: link.optional(), stamp: text.optional(), hours: z.boolean().optional(), frame: z.boolean().optional(), facts: z.array(fact).max(4).optional() }).strict(),
  z.object({ type: z.literal("about"), id, eyebrow: text.optional(), heading: text, body: text, image: image.optional(), imageSide: z.enum(["start", "end"]).optional(), imageShape: z.enum(["arch"]).optional(), highlights: z.array(fact).max(6).optional(), points: z.array(text).max(8).optional(), action: link.optional() }).strict(),
  z.object({ type: z.literal("menu"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), categories: z.array(z.object({ name: text, items: z.array(z.object({ name: text, description: text.optional(), price: price.optional(), tag: text.optional(), image: image.optional(), unit: text.optional() }).strict()).min(1).max(80) }).strict()).min(1).max(20), layout: z.enum(["list", "table"]).optional(), tone: z.literal("dark").optional() }).strict(),
  z.object({ type: z.literal("services"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), variant: z.enum(["bento", "list", "numbered"]).optional(), image: image.optional(), items: z.array(z.object({ title: text, description: text, price: price.optional(), icon: icon.optional() }).strict()).min(1).max(30) }).strict(),
  z.object({ type: z.literal("gallery"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), layout: z.enum(["mosaic", "scroll", "wall", "prints"]).optional(), images: z.array(image).min(1).max(40) }).strict(),
  z.object({ type: z.literal("contact"), id, eyebrow: text.optional(), heading: text, intro: text.optional() }).strict(),
  z.object({ type: z.literal("map"), id, eyebrow: text.optional(), heading: text, query: z.string().max(200).optional() }).strict(),
  z.object({ type: z.literal("pay"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), methods: z.array(z.object({ kind: z.enum(["telebirr", "cbe", "awash", "dashen", "abyssinia", "other"]), name: text.optional(), account: z.string().regex(/^[\d\s+\-]{6,30}$|^\[[^\]]{2,40}\]$/, "account: digits (or a [placeholder])"), holder: text }).strict()).min(1).max(6), note: text.optional() }).strict(),
  z.object({ type: z.literal("posts"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), items: z.array(z.object({ title: text, date: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "date: YYYY-MM-DD"), summary: text, body: text.optional(), image: image.optional(), tag: text.optional() }).strict()).min(1).max(60).optional(), from: z.string().regex(/^\/[a-z0-9-]+(\/[a-z0-9-]+)*$/, "from: a page path like /news").optional(), limit: z.number().int().min(1).max(12).optional(), action: link.optional() }).strict().refine((s) => Boolean(s.items) !== Boolean(s.from), "posts: give either items or from (a page with posts), not both"),
  z.object({ type: z.literal("timeline"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), items: z.array(z.object({ period: text, title: text, place: text.optional(), description: text.optional() }).strict()).min(1).max(30) }).strict(),
  z.object({ type: z.literal("testimonials"), id, eyebrow: text.optional(), heading: text, items: z.array(z.object({ quote: text, name: z.union([z.string().min(1).max(80), text]), role: text.optional() }).strict()).min(1).max(12) }).strict(),
  z.object({ type: z.literal("faq"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), items: z.array(z.object({ question: text, answer: text }).strict()).min(1).max(20) }).strict(),
  z.object({ type: z.literal("cta"), id, heading: text, body: text.optional(), primaryAction: link, secondaryAction: link.optional(), image: image.optional() }).strict(),
  z.object({ type: z.literal("cards"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), layout: z.enum(["grid", "feature", "scroll", "people", "stack", "index", "pricing"]).optional(), imageShape: z.enum(["arch"]).optional(), filters: z.boolean().optional(), items: z.array(z.object({ image: image.optional(), title: text, subtitle: text.optional(), description: text.optional(), price: price.optional(), priceNote: text.optional(), badge: text.optional(), meta: z.array(text).max(5).optional(), photos: z.array(image).max(8).optional(), action: link.optional(), detail: cardDetail.optional() }).strict()).min(1).max(24), action: link.optional(), tone: z.literal("dark").optional() }).strict(),
  z.object({ type: z.literal("stats"), id, heading: text.optional(), items: z.array(fact).min(2).max(4), tone: z.enum(["dark", "soft"]).optional() }).strict(),
  z.object({ type: z.literal("steps"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), items: z.array(z.object({ title: text, description: text.optional() }).strict()).min(2).max(8), action: link.optional() }).strict(),
  z.object({ type: z.literal("schedule"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), layout: z.enum(["list", "tiles", "week"]).optional(), dates: z.array(z.enum(["gregorian", "ethiopian", "hijri"])).max(3).optional(), items: z.array(z.object({ time: text, title: text, note: text.optional(), at: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "at: a time like 05:25 or 18:10").optional(), day: text.optional() }).strict()).min(1).max(40), footnote: text.optional() }).strict(),
  z.object({ type: z.literal("tabs"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), items: z.array(z.object({ label: text, heading: text.optional(), body: text, image: image.optional(), points: z.array(text).max(6).optional(), action: link.optional() }).strict()).min(2).max(6) }).strict(),
  z.object({ type: z.literal("give"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), amounts: z.array(z.object({ price, impact: text.optional() }).strict()).min(2).max(6), monthly: z.boolean().optional(), action: link, goal: z.object({ raised: price, target: price, label: text.optional() }).strict().optional(), image: image.optional() }).strict(),
  z.object({ type: z.literal("marquee"), id, items: z.array(text).min(2).max(12), tone: z.enum(["dark", "primary", "light"]).optional() }).strict(),
  z.object({ type: z.literal("quote"), id, quote: text, name: text.optional(), role: text.optional(), image: image.optional() }).strict(),
  formSectionSchema,
]);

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
