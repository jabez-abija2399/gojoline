import { z } from "zod";
import { normalizePhone } from "@/lib/dashboard/phone";
import { addisDay } from "@/lib/dashboard/stats";
import { WEEKDAYS, groupHours, type InfoLabels } from "./hours";
import { PAY_WAYS, type PayWay } from "./pay-ways";

export { WEEKDAYS, groupHours, mapLink, type InfoLabels, type Weekday } from "./hours";

/**
 * Business details the owner edits in the dashboard without AI or a rebuild. The published
 * site reads them at runtime (GET /api/public/sites/:id/info) and shows them instead of the
 * built-in ones; when the API can't be reached it keeps its built-in details.
 */


const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const text = (max: number) => z.string().trim().max(max);
const phone = z
  .string()
  .trim()
  .max(30)
  .refine((v) => v === "" || normalizePhone(v) !== null, { message: "phone" });
const bilingual = (max: number) => z.object({ en: text(max).optional(), am: text(max).optional() }).strict();

/** One weekday: open from/to (24-hour), or null for closed. Overnight (18:00–02:00) is allowed. */
const day = z
  .object({ open: time, close: time })
  .strict()
  .refine((d) => d.open !== d.close, { message: "hours" })
  .nullable();

export const businessInfo = z
  .object({
    phone: phone.optional(),
    /** Telegram username without @ (5–32 letters, digits, underscores). */
    telegram: z
      .string()
      .trim()
      .transform((v) => v.replace(/^@/, "").replace(/^https?:\/\/t\.me\//i, ""))
      .pipe(z.string().regex(/^$|^[A-Za-z][A-Za-z0-9_]{4,31}$/, { message: "telegram" }))
      .optional(),
    whatsapp: phone.optional(),
    address: bilingual(160).optional(),
    /** Weekdays left out have no hours set (the site keeps its own). */
    hours: z.partialRecord(z.enum(WEEKDAYS), day).optional(),
    /** The Addis Ababa day (YYYY-MM-DD) the owner marked "closed today". */
    closedOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v), { message: "date" })
      .nullable()
      .optional(),
    /** Closed until the owner says otherwise. */
    closedForNow: z.boolean().optional(),
    announcement: z.object({ on: z.boolean(), text: bilingual(120) }).strict().optional(),
    /** How customers can pay; set (even empty) it replaces the site's own list. */
    payWith: z.array(z.enum(PAY_WAYS)).max(PAY_WAYS.length).refine((w) => new Set(w).size === w.length, { message: "payWith" }).optional(),
  })
  .strict();

export type BusinessInfo = z.infer<typeof businessInfo>;

/**
 * What the site says already: `own`, the ways the AI put in site.json (`business.payWith`), to
 * start the owner's boxes from; `accounts`, the kinds of its `pay` sections' accounts, which the
 * site always shows (another bank counts as a bank transfer), as templates/site/src/lib/pay-ways.ts.
 */
export function sitePay(siteJson: string | undefined): { own: PayWay[]; accounts: PayWay[] } {
  try {
    const site = JSON.parse(siteJson ?? "{}") as { business?: { payWith?: unknown }; pages?: { sections?: { type?: unknown; methods?: { kind?: unknown }[] }[] }[] };
    const own = site.business?.payWith;
    const kinds = new Set<unknown>();
    for (const p of site.pages ?? []) for (const s of p.sections ?? []) if (s.type === "pay") for (const m of s.methods ?? []) kinds.add(m.kind === "other" ? "bank" : m.kind);
    return { own: Array.isArray(own) ? PAY_WAYS.filter((w) => own.includes(w)) : [], accounts: PAY_WAYS.filter((w) => kinds.has(w)) };
  } catch {
    return { own: [], accounts: [] };
  }
}

type Text = { en?: string; am?: string };
type Lang = "en" | "am";

/** What the published site merges over its built-in content (the template's own shapes). */
export interface PublicPatch {
  business?: {
    phone?: string;
    telegram?: string;
    whatsapp?: string;
    address?: Text;
    hours?: { days: Text; time: Text }[];
    /** The same hours by weekday, so the site can say "Open now · closes 9:00 PM". */
    week?: NonNullable<BusinessInfo["hours"]>;
    /** The day marked "closed today" and "closed for now", so that line says closed too. */
    closedOn?: string;
    closedForNow?: true;
    /** How customers can pay ("We accept Telebirr · Cash"); [] when the owner took them all off. */
    payWith?: PayWay[];
  };
  /** Lines for the thin strip above the menu: the closed notice first, then the owner's line. */
  announcement?: Text[];
}

const both = (f: (lang: Lang) => string): Text => ({ en: f("en"), am: f("am") });
const filled = (t: Text | undefined): Text | undefined => {
  if (!t) return undefined;
  const out: Text = {};
  if (t.en?.trim()) out.en = t.en.trim();
  if (t.am?.trim()) out.am = t.am.trim();
  return out.en || out.am ? out : undefined;
};

/** The public, read-only patch for the site (only what the owner chose to show; nothing private). */
export function publicPatch(info: BusinessInfo | null, labels: Record<Lang, InfoLabels>, now = Date.now(), opts: { baked?: boolean } = {}): PublicPatch {
  if (!info) return {};
  const business: NonNullable<PublicPatch["business"]> = {};
  const phone = info.phone && normalizePhone(info.phone);
  if (info.phone && phone) business.phone = info.phone.trim();
  if (info.telegram) business.telegram = info.telegram;
  const wa = info.whatsapp && normalizePhone(info.whatsapp);
  if (wa) business.whatsapp = wa.e164.slice(1);
  const address = filled(info.address);
  if (address) business.address = address;
  const hours = info.hours ? groupHours(info.hours, labels) : [];
  if (hours.length) {
    business.hours = hours;
    business.week = info.hours!;
  }
  // In the site's order, whatever order the request had.
  if (info.payWith) business.payWith = PAY_WAYS.filter((w) => info.payWith!.includes(w));
  if (info.closedForNow) business.closedForNow = true;
  // A closed day only ever applies to one day: built into the pages it would go stale, so it
  // always comes at runtime (`baked` is the copy made at publish time).
  else if (!opts.baked && info.closedOn && info.closedOn >= addisDay(now)) business.closedOn = info.closedOn;

  const announcement: Text[] = [];
  if (info.closedForNow) announcement.push(both((l) => labels[l].closedForNow));
  else if (info.closedOn && info.closedOn === addisDay(now)) announcement.push(both((l) => labels[l].closedToday));
  const line = info.announcement?.on ? filled(info.announcement.text) : undefined;
  if (line) announcement.push(line);

  return { ...(Object.keys(business).length ? { business } : {}), ...(announcement.length ? { announcement } : {}) };
}

