import { z } from "zod";

/**
 * The building blocks every section's schema shares (src/sections/registry.ts) and the site schema
 * (schema.ts) uses. Runtime mirror of the small types in types.ts.
 */
export const text = z
  .object({ en: z.string().max(4000).optional(), am: z.string().max(4000).optional() })
  .strict()
  .refine((v) => (v.en ?? v.am ?? "").trim().length > 0, "Text needs at least one language");

export const safeHref = z
  .string()
  .max(500)
  .refine(
    (h) => /^(#[\w-]*|\/[\w\-/#]*|tel:\+?[\d\s-]+|mailto:[^\s<>"]+|https:\/\/[^\s<>"]+)$/.test(h),
    "Links must be #anchor, /path, tel:, mailto: or https://",
  );

export const image = z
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

export const link = z.object({ label: text, href: safeHref }).strict();

/** A card's own page (types.ts CardDetail). */
export const cardDetail = z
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

export const fact = z.object({ value: text, label: text }).strict();
export const price = z.object({ amountMinor: z.number().int().nonnegative().max(1_000_000_000_000), currency: z.enum(["ETB", "USD"]) }).strict();
// Names the page itself uses are reserved.
export const id = z
  .string()
  .regex(/^[a-z][a-z0-9-]{0,40}$/)
  .refine((v) => !["root", "main", "site-data"].includes(v), "This id is used by the page itself; choose another")
  .optional();
export const icon = z.enum(["coffee", "utensils", "bed", "stethoscope", "school", "shopping-bag", "church", "calendar", "heart", "home", "map", "scissors", "car", "star", "phone", "check", "wifi", "clock", "users", "shield", "leaf", "award", "globe", "briefcase", "camera", "music", "book", "sparkles", "truck", "key", "building", "sun", "plane", "moon", "droplet", "mail", "message", "baby", "palette", "wrench", "chart", "graduation", "pill", "flask", "mountain", "tree", "gift", "ruler", "bath", "pin", "laptop", "handshake", "mic", "flower", "dumbbell", "bus"]);
/** A menu item's or card's own stable name (types.ts MenuItem.id, CardItem.id). */
export const itemId = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "id: lowercase words joined by hyphens").max(40);
