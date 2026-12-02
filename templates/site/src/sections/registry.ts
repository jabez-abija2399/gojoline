import { z } from "zod";
import { cardDetail, fact, icon, id, image, itemId, link, price, text } from "../lib/schema-parts.ts";
import type { Lang, Section, Text } from "../lib/types.ts";
import { checkCustomContent } from "../lib/custom-content.ts";

/**
 * Every section type in one place: its validation schema and what the builder knows about it
 * (names, purpose, category, the anchor it takes on the page, and the blocks an owner can add in
 * one tap with starter content). Its TypeScript type is in lib/types.ts and its component in
 * ./components.ts (kept apart so none of this reaches visitors' phones); TEMPLATE.md's "Sections"
 * table is the hand-tuned guide the AI reads. Adding a section: a type, an entry here, a component,
 * a row in TEMPLATE.md; test/registry.test.ts checks they all agree.
 *
 * Imported by Node directly (scripts/validate.ts), so imports carry their `.ts` extension.
 */

export type SectionType = Section["type"];
type SectionOf<T extends SectionType> = Extract<Section, { type: T }>;

/** A name or sentence for the owner in each builder language. */
export type Words = { en: string; am: string };

/** Where a block sits in the builder's "Add a section" gallery. */
export type BlockCategory = "info" | "trust" | "showcase" | "sell" | "contact";
export type Category = "top" | "story" | BlockCategory;

/** What a starter knows about the site it goes into. */
export interface StarterContext {
  /** The site's languages: starter text is written in exactly these. */
  languages: Lang[];
  /** YYYY-MM-DD, for a first news post. */
  today: string;
  /** The business has an address (a map then needs no place of its own). */
  hasAddress: boolean;
}

/**
 * A section an owner can add without the AI. Its starter content is honest placeholders in the
 * template's convention ("[your question]"), so publishing waits until they are filled
 * (hasExampleDetails in lib/publish/service.ts).
 */
export interface Block<S extends Section = Section> {
  /** Unique across the registry; the builder's API and messages use it. */
  id: string;
  name: Words;
  purpose: Words;
  category: BlockCategory;
  starter: (ctx: StarterContext) => S;
}

export interface SectionMeta<S extends Section = Section> {
  name: Words;
  purpose: Words;
  category: Category;
  /** The element id the component uses when the section has none (two sections must not share one). */
  anchor?: string;
  /** Blocks of this type the owner can add in one tap (none: only the AI adds it). */
  blocks: Block<S>[];
}

function entry<T extends SectionType, Sch extends z.ZodType>(type: T, schema: Sch, meta: SectionMeta<SectionOf<T>>) {
  return { type, schema, meta };
}

/** Text in the site's languages only. */
function say(c: StarterContext, en: string, am: string): Text {
  const out: Text = {};
  if (c.languages.includes("en")) out.en = en;
  if (c.languages.includes("am")) out.am = am;
  return out;
}

/**
 * A placeholder for a plain string (not per language), readable on every language's pages:
 * "[your account number / የሂሳብ ቁጥርዎ]" on a bilingual site.
 */
function either(c: StarterContext, en: string, am: string): string {
  const words = c.languages.map((l) => (l === "am" ? am : en));
  return `[${words.join(" / ")}]`;
}

// Shared by the form entry and lib/cloud/forms.ts (re-exported from lib/schema.ts).
export const formFieldSchema = z
  .object({
    name: z.string().regex(/^[a-z][a-z0-9_]{0,30}$/, "Field name: lowercase letters, numbers, underscores"),
    label: text,
    type: z.enum(["text", "email", "tel", "date", "time", "number", "select", "textarea"]),
    required: z.boolean().optional(),
    options: z.array(text).min(1).max(30).optional(),
    /** For "number": the smallest and largest answer accepted (checked in the browser and on the server). */
    min: z.number().int().min(-999_999_999).max(999_999_999).optional(),
    max: z.number().int().min(-999_999_999).max(999_999_999).optional(),
  })
  .strict()
  .refine((f) => f.type !== "select" || (f.options?.length ?? 0) > 0, "A select field needs options")
  .refine((f) => f.type === "number" || (f.min === undefined && f.max === undefined), "min and max are for number fields only")
  .refine((f) => f.min === undefined || f.max === undefined || f.min <= f.max, "min must not be more than max");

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

/** A custom section's id: names its file, src/custom/<id>.tsx, and is its anchor. */
export const CUSTOM_ID = /^[a-z][a-z0-9-]{1,40}$/;

export const customSectionSchema = z
  .object({
    type: z.literal("custom"),
    id: z.string().regex(CUSTOM_ID, "Custom section id: lowercase letters, numbers, dashes (its code is src/custom/<id>.tsx)").refine((v) => !["root", "main", "site-data"].includes(v), "This id is used by the page itself; choose another"),
    name: z.string().trim().min(2).max(60),
    content: z.record(z.string(), z.unknown()),
    fallback: z.record(z.string(), z.unknown()).optional(),
  })
  .strict()
  .superRefine((s, ctx) => {
    for (const p of checkCustomContent(s.content)) ctx.addIssue({ code: "custom", message: p.message, path: ["content", ...p.path] });
    if (s.fallback) {
      // A standard section (checked by its own schema), never another custom one.
      const type = s.fallback.type;
      const entry = typeof type === "string" && type !== "custom" && type in sectionRegistry ? sectionRegistry[type as Exclude<SectionType, "custom">] : null;
      const parsed = entry?.schema.safeParse(s.fallback);
      if (!parsed?.success) ctx.addIssue({ code: "custom", message: "fallback must be a valid standard section (not custom)", path: ["fallback"] });
    }
  });

// The order here is the order of the schema's union (and of its error messages).
export const sectionRegistry = {
  hero: entry(
    "hero",
    z.object({ type: z.literal("hero"), id, variant: z.enum(["split", "centered", "banner", "immersive", "portrait", "poster", "bento"]).optional(), eyebrow: text.optional(), heading: text, subheading: text.optional(), image: image.optional(), primaryAction: link.optional(), secondaryAction: link.optional(), stamp: text.optional(), hours: z.boolean().optional(), frame: z.boolean().optional(), facts: z.array(fact).max(4).optional() }).strict(),
    { name: { en: "Top banner", am: "የላይኛው ክፍል" }, purpose: { en: "The first thing visitors see: your name, a line and a button", am: "ጎብኚዎች መጀመሪያ የሚያዩት፦ ስምዎ፣ አጭር መግለጫ እና አዝራር" }, category: "top", blocks: [] },
  ),
  about: entry(
    "about",
    z.object({ type: z.literal("about"), id, eyebrow: text.optional(), heading: text, body: text, image: image.optional(), imageSide: z.enum(["start", "end"]).optional(), imageShape: z.enum(["arch"]).optional(), highlights: z.array(fact).max(6).optional(), points: z.array(text).max(8).optional(), action: link.optional() }).strict(),
    { name: { en: "About", am: "ስለ እኛ" }, purpose: { en: "Your story, with a picture", am: "ታሪክዎ ከምስል ጋር" }, category: "story", anchor: "about", blocks: [] },
  ),
  menu: entry(
    "menu",
    z.object({ type: z.literal("menu"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), categories: z.array(z.object({ name: text, items: z.array(z.object({ id: itemId.optional(), name: text, description: text.optional(), price: price.optional(), tag: text.optional(), image: image.optional(), unit: text.optional() }).strict()).min(1).max(80) }).strict()).min(1).max(20), layout: z.enum(["list", "table"]).optional(), tone: z.literal("dark").optional() }).strict(),
    // A table takes "prices" (Menu.tsx); a list "menu".
    { name: { en: "Menu or price list", am: "ምናሌ ወይም የዋጋ ዝርዝር" }, purpose: { en: "Food, drinks or items with their prices", am: "ምግብ፣ መጠጥ ወይም ዕቃዎች ከዋጋቸው ጋር" }, category: "sell", anchor: "menu", blocks: [] },
  ),
  services: entry(
    "services",
    z.object({ type: z.literal("services"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), variant: z.enum(["bento", "list", "numbered"]).optional(), image: image.optional(), items: z.array(z.object({ title: text, description: text, price: price.optional(), icon: icon.optional() }).strict()).min(1).max(30) }).strict(),
    { name: { en: "Services", am: "አገልግሎቶች" }, purpose: { en: "What you offer, in short cards", am: "የሚያቀርቡት በአጭር ካርዶች" }, category: "sell", anchor: "services", blocks: [] },
  ),
  gallery: entry(
    "gallery",
    z.object({ type: z.literal("gallery"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), layout: z.enum(["mosaic", "scroll", "wall", "prints"]).optional(), images: z.array(image).min(1).max(40) }).strict(),
    {
      name: { en: "Photo gallery", am: "የፎቶ ማሳያ" },
      purpose: { en: "Your best photos; each opens large", am: "ምርጥ ፎቶዎችዎ፤ እያንዳንዱ በትልቁ ይከፈታል" },
      category: "showcase",
      anchor: "gallery",
      blocks: [
        {
          id: "gallery",
          name: { en: "Photo gallery", am: "የፎቶ ማሳያ" },
          purpose: { en: "Your best photos; each opens large", am: "ምርጥ ፎቶዎችዎ፤ እያንዳንዱ በትልቁ ይከፈታል" },
          category: "showcase",
          starter: (c) => ({
            type: "gallery",
            heading: say(c, "Photos", "ፎቶዎች"),
            layout: "mosaic",
            images: (["work", "people", "event", "home"] as const).map((art) => ({ art, alt: say(c, "[describe this photo]", "[ይህን ፎቶ ይግለጹ]") })),
          }),
        },
      ],
    },
  ),
  contact: entry(
    "contact",
    z.object({ type: z.literal("contact"), id, eyebrow: text.optional(), heading: text, intro: text.optional() }).strict(),
    {
      name: { en: "Contact", am: "አድራሻ" },
      purpose: { en: "Call and Telegram buttons, address and hours", am: "የመደወያና የቴሌግራም አዝራሮች፣ አድራሻ እና የሥራ ሰዓት" },
      category: "contact",
      anchor: "contact",
      blocks: [
        {
          id: "contact",
          name: { en: "Contact", am: "አድራሻ" },
          purpose: { en: "Call and Telegram buttons, address and opening hours", am: "የመደወያና የቴሌግራም አዝራሮች፣ አድራሻ እና የሥራ ሰዓት" },
          category: "contact",
          starter: (c) => ({ type: "contact", heading: say(c, "Get in touch", "ያግኙን"), intro: say(c, "[when and how to reach you]", "[መቼና እንዴት እንደሚገኙ]") }),
        },
      ],
    },
  ),
  map: entry(
    "map",
    z.object({ type: z.literal("map"), id, eyebrow: text.optional(), heading: text, query: z.string().max(200).optional() }).strict(),
    {
      name: { en: "Map", am: "ካርታ" },
      purpose: { en: "Where you are; opens the maps app", am: "ያሉበትን ቦታ ያሳያል፤ የካርታ መተግበሪያውን ይከፍታል" },
      category: "contact",
      anchor: "map",
      blocks: [
        {
          id: "map",
          name: { en: "Map", am: "ካርታ" },
          purpose: { en: "Where you are; opens the maps app", am: "ያሉበትን ቦታ ያሳያል፤ የካርታ መተግበሪያውን ይከፍታል" },
          category: "contact",
          // With an address the map shows it; without one, the place is still to be given.
          starter: (c) => ({ type: "map", heading: say(c, "Find us", "እኛን ለማግኘት"), ...(c.hasAddress ? {} : { query: either(c, "your area and city", "አካባቢዎና ከተማዎ") }) }),
        },
      ],
    },
  ),
  pay: entry(
    "pay",
    z.object({ type: z.literal("pay"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), methods: z.array(z.object({ kind: z.enum(["telebirr", "cbe", "awash", "dashen", "abyssinia", "other"]), name: text.optional(), account: z.string().regex(/^[\d\s+\-]{6,30}$|^\[[^\]]{2,40}\]$/, "account: digits (or a [placeholder])"), holder: text }).strict()).min(1).max(6), note: text.optional() }).strict(),
    {
      name: { en: "How to pay", am: "የክፍያ መንገዶች" },
      purpose: { en: "Telebirr and bank accounts, each with a copy button", am: "ቴሌብር እና የባንክ ሂሳቦች፣ እያንዳንዱ ከመገልበጫ አዝራር ጋር" },
      category: "sell",
      anchor: "pay",
      blocks: [
        {
          id: "pay",
          name: { en: "How to pay", am: "የክፍያ መንገዶች" },
          purpose: { en: "Telebirr and bank accounts, each with a copy button", am: "ቴሌብር እና የባንክ ሂሳቦች፣ እያንዳንዱ ከመገልበጫ አዝራር ጋር" },
          category: "sell",
          starter: (c) => ({
            type: "pay",
            heading: say(c, "How to pay", "እንዴት እንደሚከፍሉ"),
            methods: [
              { kind: "telebirr", account: either(c, "Telebirr number", "የቴሌብር ቁጥርዎ"), holder: say(c, "[name on the account]", "[የሂሳቡ ባለቤት ስም]") },
              { kind: "cbe", account: either(c, "account number", "የሂሳብ ቁጥርዎ"), holder: say(c, "[name on the account]", "[የሂሳቡ ባለቤት ስም]") },
            ],
          }),
        },
      ],
    },
  ),
  posts: entry(
    "posts",
    z.object({ type: z.literal("posts"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), items: z.array(z.object({ title: text, date: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "date: YYYY-MM-DD"), summary: text, body: text.optional(), image: image.optional(), tag: text.optional() }).strict()).min(1).max(60).optional(), from: z.string().regex(/^\/[a-z0-9-]+(\/[a-z0-9-]+)*$/, "from: a page path like /news").optional(), limit: z.number().int().min(1).max(12).optional(), action: link.optional() }).strict().refine((s) => Boolean(s.items) !== Boolean(s.from), "posts: give either items or from (a page with posts), not both"),
    {
      name: { en: "News", am: "ዜናዎች" },
      purpose: { en: "Updates and offers, newest first", am: "አዳዲስ መረጃዎችና ቅናሾች፣ አዲሱ መጀመሪያ" },
      category: "info",
      anchor: "news",
      blocks: [
        {
          id: "posts",
          name: { en: "News", am: "ዜናዎች" },
          purpose: { en: "Updates and offers, newest first", am: "አዳዲስ መረጃዎችና ቅናሾች፣ አዲሱ መጀመሪያ" },
          category: "info",
          starter: (c) => ({
            type: "posts",
            heading: say(c, "News", "ዜናዎች"),
            items: [{ title: say(c, "[your news headline]", "[የዜናዎ ርዕስ]"), date: c.today, summary: say(c, "[one or two sentences about it]", "[ስለ ዜናው አንድ ወይም ሁለት ዓረፍተ ነገር]") }],
          }),
        },
      ],
    },
  ),
  timeline: entry(
    "timeline",
    z.object({ type: z.literal("timeline"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), items: z.array(z.object({ period: text, title: text, place: text.optional(), description: text.optional() }).strict()).min(1).max(30) }).strict(),
    { name: { en: "Timeline", am: "የጊዜ ቅደም ተከተል" }, purpose: { en: "Experience or milestones, newest first", am: "ልምድ ወይም ዋና ዋና ክንውኖች፣ አዲሱ መጀመሪያ" }, category: "story", anchor: "timeline", blocks: [] },
  ),
  testimonials: entry(
    "testimonials",
    z.object({ type: z.literal("testimonials"), id, eyebrow: text.optional(), heading: text, items: z.array(z.object({ quote: text, name: z.union([z.string().min(1).max(80), text]), role: text.optional() }).strict()).min(1).max(12) }).strict(),
    {
      name: { en: "Testimonials", am: "የደንበኞች አስተያየት" },
      purpose: { en: "What customers say, in their own words", am: "ደንበኞች የሚሉት በራሳቸው ቃል" },
      category: "trust",
      anchor: "testimonials",
      blocks: [
        {
          id: "testimonials",
          name: { en: "Testimonials", am: "የደንበኞች አስተያየት" },
          purpose: { en: "What customers say, in their own words", am: "ደንበኞች የሚሉት በራሳቸው ቃል" },
          category: "trust",
          starter: (c) => ({
            type: "testimonials",
            heading: say(c, "What our customers say", "ደንበኞቻችን ምን ይላሉ"),
            items: [0, 1].map(() => ({ quote: say(c, "[what a customer said, in their words]", "[ደንበኛው በራሱ ቃል የተናገረው]"), name: say(c, "[customer's name]", "[የደንበኛው ስም]"), role: say(c, "[who they are]", "[ማን እንደሆኑ]") })),
          }),
        },
      ],
    },
  ),
  faq: entry(
    "faq",
    z.object({ type: z.literal("faq"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), items: z.array(z.object({ question: text, answer: text }).strict()).min(1).max(20) }).strict(),
    {
      name: { en: "Questions and answers", am: "ጥያቄና መልስ" },
      purpose: { en: "The questions customers always ask, answered", am: "ደንበኞች ሁልጊዜ የሚጠይቋቸው ጥያቄዎችና መልሶቻቸው" },
      category: "info",
      anchor: "faq",
      blocks: [
        {
          id: "faq",
          name: { en: "Questions and answers", am: "ጥያቄና መልስ" },
          purpose: { en: "The questions customers always ask, answered", am: "ደንበኞች ሁልጊዜ የሚጠይቋቸው ጥያቄዎችና መልሶቻቸው" },
          category: "info",
          starter: (c) => ({
            type: "faq",
            heading: say(c, "Questions people ask", "ብዙ ጊዜ የሚጠየቁ ጥያቄዎች"),
            items: [
              { question: say(c, "[your most common question]", "[በብዛት የሚጠየቁት ጥያቄ]"), answer: say(c, "[your short answer]", "[አጭር መልስዎ]") },
              { question: say(c, "[another question people ask]", "[ሌላ የሚጠየቁት ጥያቄ]"), answer: say(c, "[your short answer]", "[አጭር መልስዎ]") },
              { question: say(c, "[a third question]", "[ሦስተኛ ጥያቄ]"), answer: say(c, "[your short answer]", "[አጭር መልስዎ]") },
            ],
          }),
        },
      ],
    },
  ),
  cta: entry(
    "cta",
    z.object({ type: z.literal("cta"), id, heading: text, body: text.optional(), primaryAction: link, secondaryAction: link.optional(), image: image.optional() }).strict(),
    {
      name: { en: "Call to action", am: "የጥሪ ክፍል" },
      purpose: { en: "One clear ask on a bold band: book, call, visit", am: "በደማቅ ክፍል አንድ ግልጽ ጥሪ፦ ይያዙ፣ ይደውሉ፣ ይጎብኙ" },
      category: "contact",
      blocks: [
        {
          id: "cta",
          name: { en: "Call to action", am: "የጥሪ ክፍል" },
          purpose: { en: "One clear ask on a bold band: book, call, visit", am: "በደማቅ ክፍል አንድ ግልጽ ጥሪ፦ ይያዙ፣ ይደውሉ፣ ይጎብኙ" },
          category: "contact",
          starter: (c) => ({
            type: "cta",
            id: "cta",
            heading: say(c, "[what should visitors do next?]", "[ጎብኚዎች ቀጥሎ ምን ያድርጉ?]"),
            body: say(c, "[one line on why they should]", "[ለምን እንደሚገባቸው በአንድ መስመር]"),
            primaryAction: { label: say(c, "Contact us", "ያግኙን"), href: "#contact" },
          }),
        },
      ],
    },
  ),
  cards: entry(
    "cards",
    z.object({ type: z.literal("cards"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), layout: z.enum(["grid", "feature", "scroll", "people", "stack", "index", "pricing"]).optional(), imageShape: z.enum(["arch"]).optional(), filters: z.boolean().optional(), items: z.array(z.object({ id: itemId.optional(), image: image.optional(), title: text, subtitle: text.optional(), description: text.optional(), price: price.optional(), priceNote: text.optional(), badge: text.optional(), meta: z.array(text).max(5).optional(), photos: z.array(image).max(8).optional(), action: link.optional(), detail: cardDetail.optional() }).strict()).min(1).max(24), action: link.optional(), tone: z.literal("dark").optional() }).strict(),
    {
      name: { en: "Picture cards", am: "የምስል ካርዶች" },
      purpose: { en: "Rooms, products or projects as cards", am: "ክፍሎች፣ ምርቶች ወይም ሥራዎች በካርድ" },
      category: "showcase",
      anchor: "cards",
      blocks: [
        {
          id: "team",
          name: { en: "Team", am: "ቡድን" },
          purpose: { en: "A portrait of each person with their name and role", am: "የእያንዳንዱ ሰው ፎቶ ከስሙና ከሥራው ጋር" },
          category: "showcase",
          starter: (c) => ({
            type: "cards",
            id: "team",
            layout: "people",
            heading: say(c, "Our team", "ቡድናችን"),
            items: [0, 1, 2].map(() => ({ image: { art: "portrait" as const, alt: say(c, "[person's name]", "[የሰውየው ስም]") }, title: say(c, "[name]", "[ስም]"), subtitle: say(c, "[their role]", "[ሥራቸው]") })),
          }),
        },
        {
          id: "pricing",
          name: { en: "Pricing plans", am: "የዋጋ ጥቅሎች" },
          purpose: { en: "2 to 4 plans or packages side by side", am: "ከ2 እስከ 4 ጥቅሎች ጎን ለጎን" },
          category: "sell",
          starter: (c) => ({
            type: "cards",
            id: "plans",
            layout: "pricing",
            heading: say(c, "Plans and prices", "ጥቅሎችና ዋጋዎች"),
            items: [0, 1, 2].map(() => ({
              title: say(c, "[plan name]", "[የጥቅሉ ስም]"),
              // The price field takes a real amount; until the owner gives one, it is written here.
              subtitle: say(c, "[price]", "[ዋጋ]"),
              meta: [say(c, "[what is included]", "[የሚካተተው]"), say(c, "[something else included]", "[ሌላ የሚካተት]")],
              action: { label: say(c, "Ask about this plan", "ስለዚህ ጥቅል ይጠይቁ"), href: "#contact" },
            })),
          }),
        },
      ],
    },
  ),
  stats: entry(
    "stats",
    z.object({ type: z.literal("stats"), id, heading: text.optional(), items: z.array(fact).min(2).max(4), tone: z.enum(["dark", "soft"]).optional() }).strict(),
    {
      name: { en: "Numbers", am: "ቁጥሮች" },
      purpose: { en: "2 to 4 big numbers: years, customers, rooms", am: "ከ2 እስከ 4 ትላልቅ ቁጥሮች፦ ዓመታት፣ ደንበኞች፣ ክፍሎች" },
      category: "trust",
      blocks: [
        {
          id: "stats",
          name: { en: "Numbers", am: "ቁጥሮች" },
          purpose: { en: "2 to 4 big numbers: years, customers, rooms", am: "ከ2 እስከ 4 ትላልቅ ቁጥሮች፦ ዓመታት፣ ደንበኞች፣ ክፍሎች" },
          category: "trust",
          // Four, so the band fills its rows on phones (two by two) and on computers.
          starter: (c) => ({ type: "stats", id: "stats", items: [0, 1, 2, 3].map(() => ({ value: say(c, "[number]", "[ቁጥር]"), label: say(c, "[what it counts]", "[የሚቆጥረው]") })) }),
        },
      ],
    },
  ),
  steps: entry(
    "steps",
    z.object({ type: z.literal("steps"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), items: z.array(z.object({ title: text, description: text.optional() }).strict()).min(2).max(8), action: link.optional() }).strict(),
    {
      name: { en: "Steps", am: "ደረጃዎች" },
      purpose: { en: "How it works, in order", am: "እንዴት እንደሚሠራ፣ በቅደም ተከተል" },
      category: "info",
      anchor: "steps",
      blocks: [
        {
          id: "steps",
          name: { en: "Steps", am: "ደረጃዎች" },
          purpose: { en: "How it works, in order: booking, ordering, joining", am: "እንዴት እንደሚሠራ በቅደም ተከተል፦ ቦታ ማስያዝ፣ ማዘዝ፣ መመዝገብ" },
          category: "info",
          starter: (c) => ({
            type: "steps",
            heading: say(c, "How it works", "እንዴት እንደሚሠራ"),
            items: [
              { title: say(c, "[first step]", "[የመጀመሪያው ደረጃ]"), description: say(c, "[what happens then]", "[በዚህ ደረጃ የሚሆነው]") },
              { title: say(c, "[second step]", "[ሁለተኛው ደረጃ]"), description: say(c, "[what happens then]", "[በዚህ ደረጃ የሚሆነው]") },
              { title: say(c, "[third step]", "[ሦስተኛው ደረጃ]"), description: say(c, "[what happens then]", "[በዚህ ደረጃ የሚሆነው]") },
            ],
          }),
        },
      ],
    },
  ),
  schedule: entry(
    "schedule",
    z.object({ type: z.literal("schedule"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), layout: z.enum(["list", "tiles", "week"]).optional(), dates: z.array(z.enum(["gregorian", "ethiopian", "hijri"])).max(3).optional(), items: z.array(z.object({ time: text, title: text, note: text.optional(), at: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "at: a time like 05:25 or 18:10").optional(), day: text.optional() }).strict()).min(1).max(40), footnote: text.optional() }).strict(),
    {
      name: { en: "Times", am: "ሰዓቶች" },
      purpose: { en: "Service, prayer, class or event times", am: "የአገልግሎት፣ የጸሎት፣ የትምህርት ወይም የዝግጅት ሰዓቶች" },
      category: "info",
      anchor: "schedule",
      blocks: [
        {
          id: "schedule",
          name: { en: "Times", am: "ሰዓቶች" },
          purpose: { en: "Service, prayer, class or event times", am: "የአገልግሎት፣ የጸሎት፣ የትምህርት ወይም የዝግጅት ሰዓቶች" },
          category: "info",
          starter: (c) => ({
            type: "schedule",
            heading: say(c, "Times", "ሰዓቶች"),
            layout: "list",
            items: [0, 1, 2].map(() => ({ time: say(c, "[time]", "[ሰዓት]"), title: say(c, "[what happens then]", "[በዚያ ሰዓት የሚካሄደው]") })),
          }),
        },
      ],
    },
  ),
  tabs: entry(
    "tabs",
    z.object({ type: z.literal("tabs"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), items: z.array(z.object({ label: text, heading: text.optional(), body: text, image: image.optional(), points: z.array(text).max(6).optional(), action: link.optional() }).strict()).min(2).max(6) }).strict(),
    { name: { en: "Tabs", am: "ትሮች" }, purpose: { en: "Topics that each swap a picture and a text", am: "እያንዳንዳቸው ምስልና ጽሑፍ የሚቀይሩ ርዕሶች" }, category: "info", anchor: "tabs", blocks: [] },
  ),
  give: entry(
    "give",
    z.object({ type: z.literal("give"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), amounts: z.array(z.object({ price, impact: text.optional() }).strict()).min(2).max(6), monthly: z.boolean().optional(), action: link, goal: z.object({ raised: price, target: price, label: text.optional() }).strict().optional(), image: image.optional() }).strict(),
    { name: { en: "Giving", am: "ልገሳ" }, purpose: { en: "Donation amounts and a goal bar", am: "የልገሳ መጠኖችና የግብ መለኪያ" }, category: "sell", anchor: "giving", blocks: [] },
  ),
  marquee: entry(
    "marquee",
    z.object({ type: z.literal("marquee"), id, items: z.array(text).min(2).max(12), tone: z.enum(["dark", "primary", "light"]).optional() }).strict(),
    { name: { en: "Moving ribbon", am: "ተንቀሳቃሽ ሪባን" }, purpose: { en: "Short words moving slowly across the page", am: "በገጹ ላይ ቀስ ብለው የሚንቀሳቀሱ አጫጭር ቃላት" }, category: "story", blocks: [] },
  ),
  quote: entry(
    "quote",
    z.object({ type: z.literal("quote"), id, quote: text, name: text.optional(), role: text.optional(), image: image.optional() }).strict(),
    { name: { en: "Big quote", am: "ትልቅ ጥቅስ" }, purpose: { en: "One strong sentence in large type", am: "በትልቅ ፊደል አንድ ጠንካራ ዓረፍተ ነገር" }, category: "story", blocks: [] },
  ),
  booking: entry(
    "booking",
    z.object({ type: z.literal("booking"), id, eyebrow: text.optional(), heading: text, intro: text.optional(), services: z.array(z.object({ id: itemId.optional(), name: text, description: text.optional(), duration: z.number().int().min(5).max(480).multipleOf(5, "duration: minutes, a multiple of 5"), price: price.optional() }).strict()).max(20).optional() }).strict(),
    {
      name: { en: "Bookings", am: "ቀጠሮ ማስያዣ" },
      purpose: { en: "Customers pick a service, a day and a free time", am: "ደንበኞች አገልግሎት፣ ቀንና ክፍት ሰዓት ይመርጣሉ" },
      category: "contact",
      // Not "booking": booking forms are usually `"id": "booking"`, and two sections can't share an id.
      anchor: "book",
      blocks: [
        {
          id: "booking",
          name: { en: "Bookings", am: "ቀጠሮ ማስያዣ" },
          purpose: { en: "Customers pick a service, a day and a free time; you confirm", am: "ደንበኞች አገልግሎት፣ ቀንና ክፍት ሰዓት ይመርጣሉ፤ እርስዎ ያረጋግጣሉ" },
          category: "contact",
          starter: (c) => ({
            type: "booking",
            heading: say(c, "Book a time", "ቀጠሮ ይያዙ"),
            intro: say(c, "[what customers can book, in one line]", "[ደንበኞች ምን ማስያዝ እንደሚችሉ በአንድ መስመር]"),
            services: [{ name: say(c, "[service name]", "[የአገልግሎቱ ስም]"), duration: 30 }],
          }),
        },
      ],
    },
  ),
  reviews: entry(
    "reviews",
    // No reviews, names or ratings here: approved customer reviews are added by Gojoline at publish.
    z.object({ type: z.literal("reviews"), id, eyebrow: text.optional(), heading: text, intro: text.optional() }).strict(),
    {
      name: { en: "Customer reviews", am: "የደንበኞች ግምገማዎች" },
      purpose: { en: "Customers write reviews on your site; you approve each one", am: "ደንበኞች በድረ-ገጽዎ ግምገማ ይጽፋሉ፤ እያንዳንዱን እርስዎ ያጸድቃሉ" },
      category: "trust",
      anchor: "reviews",
      blocks: [
        {
          id: "reviews",
          name: { en: "Customer reviews", am: "የደንበኞች ግምገማዎች" },
          purpose: { en: "Customers write reviews; you approve each one before it shows", am: "ደንበኞች ግምገማ ይጽፋሉ፤ ከመታየቱ በፊት እያንዳንዱን እርስዎ ያጸድቃሉ" },
          category: "trust",
          starter: (c) => ({ type: "reviews", heading: say(c, "What our customers say", "ደንበኞቻችን የሚሉት") }),
        },
      ],
    },
  ),
  form: entry("form", formSectionSchema, {
    name: { en: "Form", am: "ቅጽ" },
    purpose: { en: "Bookings, orders or messages sent to your dashboard", am: "ወደ ዳሽቦርድዎ የሚላኩ ቦታ ማስያዣዎች፣ ትዕዛዞች ወይም መልዕክቶች" },
    category: "contact",
    blocks: [],
  }),
  // Code written for one site by the custom-section tool (pilot); never added in one tap.
  custom: entry("custom", customSectionSchema, {
    name: { en: "Special section", am: "ልዩ ክፍል" },
    purpose: { en: "Made for this site when no standard section fits", am: "ከመደበኛ ክፍሎቹ አንዱም ሳይስማማ ሲቀር ለዚህ ድረ-ገጽ የተሠራ ክፍል" },
    category: "info",
    blocks: [],
  }),
} satisfies { [K in SectionType]: { type: K; schema: z.ZodType; meta: SectionMeta<SectionOf<K>> } };

type Registry = typeof sectionRegistry;
/** Any one section's schema, typed precisely (the site schema's union is built from these). */
export type AnySectionSchema = Registry[SectionType]["schema"];

export const SECTION_TYPES = Object.keys(sectionRegistry) as SectionType[];

/** The schemas in registry order, ready for z.discriminatedUnion. */
export const sectionSchemas = SECTION_TYPES.map((t) => sectionRegistry[t].schema) as unknown as [AnySectionSchema, ...AnySectionSchema[]];

/** Every block an owner can add in one tap, in registry order. */
export const BLOCKS: Block[] = SECTION_TYPES.flatMap((t) => sectionRegistry[t].meta.blocks as Block[]);
export const BLOCK_IDS = BLOCKS.map((b) => b.id);

export function findBlock(id: string): Block | undefined {
  return BLOCKS.find((b) => b.id === id);
}

/** The id a section takes on its page: its own, else its component's default. */
export function sectionAnchor(section: Section): string | undefined {
  return section.id ?? (sectionRegistry[section.type].meta as SectionMeta).anchor;
}
