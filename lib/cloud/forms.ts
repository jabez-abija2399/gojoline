import { z } from "zod";

import { formFieldSchema, formSectionSchema } from "@/templates/site/src/lib/schema";
import { dateProblem, isRealDate, rangeProblem } from "@/templates/site/src/lib/form-range";

/**
 * Form definitions as written in site.json. One definition: the site template's own form schema
 * (templates/site/src/lib/schema.ts), so anything a site can build with is registered at publish.
 * A copy here once missed `eyebrow`, and forms with one were dropped silently (2026-11-19).
 */
export const formFieldDef = formFieldSchema;
export const formDef = formSectionSchema;

export type FormDef = z.infer<typeof formDef>;

/** Must match ORDER_FORM_ID in the site template (src/components/Order.tsx). */
export const ORDER_FORM: FormDef = formDef.parse({
  type: "form",
  id: "web-order",
  kind: "order",
  // Started on the site, sent in the owner's chat: the chat message is the real order.
  heading: { en: "Website order (confirm in your chat)", am: "የድረ-ገጽ ትዕዛዝ (በቻትዎ ያረጋግጡ)" },
  submitLabel: { en: "Send order", am: "ትዕዛዝ ላክ" },
  successMessage: { en: "Order received.", am: "ትዕዛዙ ደርሷል።" },
  fields: [
    { name: "items", label: { en: "Items", am: "ዕቃዎች" }, type: "textarea", required: true },
    { name: "total", label: { en: "Total shown to the customer", am: "ለደንበኛው የታየው ጠቅላላ" }, type: "text", required: true },
    { name: "method", label: { en: "Pickup or delivery", am: "መውሰድ ወይስ ማድረስ" }, type: "text" },
    { name: "name", label: { en: "Name", am: "ስም" }, type: "text" },
    { name: "address", label: { en: "Deliver to", am: "የሚደርስበት ቦታ" }, type: "textarea" },
    { name: "note", label: { en: "Note", am: "ማስታወሻ" }, type: "textarea" },
    // Filled by the Data API only (lib/cloud/submit.ts): items marked sold out when the order came.
    { name: "sold_out", label: { en: "Sold out when ordered", am: "ሲታዘዝ ያለቀ" }, type: "textarea" },
  ],
});

export interface FormScan {
  forms: FormDef[];
  /** Form sections that can't be registered (id, or "?" when it has none): publishing stops. */
  invalid: string[];
}

/** Every form section in a site.json, registrable or not. Bad JSON yields nothing. */
export function scanForms(siteJson: string): FormScan {
  let site: unknown;
  try {
    site = JSON.parse(siteJson);
  } catch {
    return { forms: [], invalid: [] };
  }
  const pages = (site as { pages?: unknown })?.pages;
  const forms: FormDef[] = [];
  const invalid: string[] = [];
  for (const page of Array.isArray(pages) ? pages : []) {
    const sections = (page as { sections?: unknown })?.sections;
    for (const section of Array.isArray(sections) ? sections : []) {
      if ((section as { type?: unknown })?.type !== "form") continue;
      const parsed = formDef.safeParse(section);
      const id = (section as { id?: unknown }).id;
      if (!parsed.success) invalid.push(typeof id === "string" ? id : "?");
      // Reserved for the basket's orders (its fields, and the server-only sold-out flag).
      else if (parsed.data.id === ORDER_FORM.id) invalid.push(parsed.data.id);
      else if (forms.some((f) => f.id === parsed.data.id)) invalid.push(parsed.data.id);
      else forms.push(parsed.data);
    }
  }
  // Orders from the basket are kept like form answers, under a form of their own.
  const ordering = (site as { ordering?: { enabled?: unknown } })?.ordering;
  if (ordering?.enabled === true && !forms.some((f) => f.id === ORDER_FORM.id)) forms.push(ORDER_FORM);
  return { forms, invalid };
}

/** All valid forms in a site.json. Publishing uses `scanForms` so an invalid one stops it. */
export function extractForms(siteJson: string): FormDef[] {
  return scanForms(siteJson).forms;
}

const MAX = { textarea: 2000, default: 300 };

export type SubmissionCheck =
  | { ok: true; data: Record<string, string> }
  /** `range`: a number outside the field's min/max (the site shows its own message for it). */
  | { ok: false; field: string; reason?: "range"; min?: number; max?: number };

/** Checks visitor answers against the owner's form. Unknown fields are dropped. */
export function checkSubmission(form: FormDef, answers: unknown): SubmissionCheck {
  const input = (answers && typeof answers === "object" ? answers : {}) as Record<string, unknown>;
  const data: Record<string, string> = {};
  for (const f of form.fields) {
    const raw = input[f.name];
    const value = typeof raw === "string" ? raw.trim() : "";
    if (!value) {
      if (f.required) return { ok: false, field: f.name };
      continue;
    }
    if (value.length > (f.type === "textarea" ? MAX.textarea : MAX.default)) return { ok: false, field: f.name };
    const valid =
      f.type === "email" ? z.email().safeParse(value).success
      : f.type === "tel" ? /^[+\d][\d\s\-()]{5,20}$/.test(value)
      : f.type === "number" ? /^-?\d{1,9}(\.\d{1,2})?$/.test(value)
      : f.type === "date" ? isRealDate(value)
      : f.type === "time" ? /^\d{2}:\d{2}$/.test(value)
      : f.type === "select" ? (f.options ?? []).some((o) => o.en === value || o.am === value)
      : true;
    if (!valid) return { ok: false, field: f.name };
    if (rangeProblem(f, value)) return { ok: false, field: f.name, reason: "range", ...(f.min !== undefined ? { min: f.min } : {}), ...(f.max !== undefined ? { max: f.max } : {}) };
    // A booking or order for a day already gone. "Today" is the visitor's, which can be up to a
    // day behind UTC (UTC-12): compare with the UTC date 36 hours ago, whatever the server's zone.
    if (dateProblem(f, value, new Date(Date.now() - 36 * 60 * 60 * 1000).toISOString().slice(0, 10))) return { ok: false, field: f.name };
    data[f.name] = value;
  }
  return { ok: true, data };
}
