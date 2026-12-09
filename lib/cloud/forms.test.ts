import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formFieldSchema, formSectionSchema, siteSchema } from "@/templates/site/src/lib/schema";
import { PRESET_IDS, presetSiteJson } from "@/lib/template/presets";
import { checkSubmission, extractForms, ORDER_FORM, scanForms } from "./forms";

const starter = readFileSync("templates/site/src/site.json", "utf8");

describe("extractForms", () => {
  it("reads the template's starter booking form (schemas stay in sync)", () => {
    const forms = extractForms(starter);
    expect(forms.map((f) => f.id)).toEqual(["booking"]);
    expect(forms[0]!.fields.map((f) => f.name)).toEqual(["name", "phone", "date", "guests"]);
  });
  it("ignores bad JSON and invalid forms", () => {
    expect(extractForms("{")).toEqual([]);
    expect(extractForms(JSON.stringify({ pages: [{ sections: [{ type: "form", id: "x" }] }] }))).toEqual([]);
  });
});

/** One form per field type with every optional property the template allows set. */
const FIELD_TYPES = formFieldSchema.shape.type.options;
const fullField = (type: (typeof FIELD_TYPES)[number], i: number) => ({
  name: `f_${i}`,
  label: { en: "Label", am: "መለያ" },
  type,
  required: true,
  options: [{ en: "One", am: "አንድ" }],
  ...(type === "number" ? { min: 1, max: 20 } : {}),
});
const fullForm = (kind: string, type: (typeof FIELD_TYPES)[number]) => ({
  type: "form",
  id: `form-${kind}-${type}`,
  kind,
  eyebrow: { en: "Book a table", am: "ጠረጴዛ ይያዙ" },
  heading: { en: "Reserve", am: "ይያዙ" },
  intro: { en: "We call back", am: "እንደውላለን" },
  fields: FIELD_TYPES.map((t, i) => fullField(t, i)).concat(fullField(type, 99)),
  submitLabel: { en: "Send", am: "ላክ" },
  successMessage: { en: "Thanks", am: "እናመሰግናለን" },
});

describe("template and cloud form schemas (one definition, no drift)", () => {
  it("the samples set every property the template's form and field schemas have", () => {
    expect(Object.keys(fullForm("booking", "text")).sort()).toEqual(Object.keys(formSectionSchema.shape).sort());
    expect(Object.keys(fullField("number", 0)).sort()).toEqual(Object.keys(formFieldSchema.shape).sort());
  });
  const kinds = formSectionSchema.shape.kind.options;
  const cases = kinds.flatMap((kind) => FIELD_TYPES.map((type) => [kind, type] as const));
  it.each(cases)("a %s form with a %s field the template builds is registered", (kind, type) => {
    const form = fullForm(kind, type);
    const site = { name: { en: "S" }, languages: ["en", "am"], theme: { primary: "#8A4B24", accent: "#1F2937", background: "#FFFFFF", text: "#111111", font: "modern", radius: "small" }, business: {}, pages: [{ path: "/", title: { en: "Home" }, sections: [form] }] };
    expect(siteSchema.safeParse(site).success).toBe(true);
    const scan = scanForms(JSON.stringify(site));
    expect(scan.invalid).toEqual([]);
    expect(scan.forms).toEqual([form]);
  });
  it.each(PRESET_IDS)("every form in the %s preset is registered", (id) => {
    expect(scanForms(presetSiteJson(id)).invalid).toEqual([]);
  });
  it("reports forms it can't register instead of dropping them silently", () => {
    const bad = { pages: [{ sections: [{ type: "form", id: "booking", fields: [] }, { type: "form" }, { type: "hero" }] }] };
    expect(scanForms(JSON.stringify(bad))).toEqual({ forms: [], invalid: ["booking", "?"] });
  });
});

describe("checkSubmission", () => {
  const form = extractForms(starter)[0]!;
  it("accepts valid answers and drops unknown fields", () => {
    expect(checkSubmission(form, { name: " Abebe ", phone: "0911 234 567", date: "2099-12-01", guests: "4", extra: "x" })).toEqual({
      ok: true,
      data: { name: "Abebe", phone: "0911 234 567", date: "2099-12-01", guests: "4" },
    });
  });
  it.each([
    [{ phone: "0911234567", date: "2099-12-01" }, "name"],
    [{ name: "A", phone: "call me", date: "2099-12-01" }, "phone"],
    [{ name: "A", phone: "0911234567", date: "tomorrow" }, "date"],
    [{ name: "A", phone: "0911234567", date: "2099-12-01", guests: "lots" }, "guests"],
    [{ name: "x".repeat(301), phone: "0911234567", date: "2099-12-01" }, "name"],
    [{ name: "A", phone: "0911234567", date: "2020-01-01" }, "date"],
  ])("rejects %j at %s", (answers, field) => {
    expect(checkSubmission(form, answers)).toEqual({ ok: false, field });
  });
  it("lets other date fields be in the past, but never an impossible day", () => {
    const f = { ...form, fields: [{ name: "date_of_birth", label: { en: "Born" }, type: "date" as const, required: true }, { name: "last_visit", label: { en: "Last visit" }, type: "date" as const }] };
    expect(checkSubmission(f, { date_of_birth: "1990-05-01", last_visit: "2025-03-02" }).ok).toBe(true);
    expect(checkSubmission(f, { date_of_birth: "1990-13-45" })).toEqual({ ok: false, field: "date_of_birth" });
  });
  it("checks select options and emails", () => {
    const f = { ...form, fields: [{ name: "size", label: { en: "Size" }, type: "select" as const, options: [{ en: "Small", am: "ትንሽ" }] }, { name: "email", label: { en: "E" }, type: "email" as const }] };
    expect(checkSubmission(f, { size: "ትንሽ", email: "a@b.co" }).ok).toBe(true);
    expect(checkSubmission(f, { size: "Huge" })).toEqual({ ok: false, field: "size" });
    expect(checkSubmission(f, { email: "nope" })).toEqual({ ok: false, field: "email" });
  });
});

describe("number fields with a minimum and maximum", () => {
  const guests = { name: "guests", label: { en: "Guests" }, type: "number" as const, required: true, min: 1, max: 20 };
  const form = { ...extractForms(starter)[0]!, fields: [guests] };
  it("the starter's booking form asks for 1 to 20 guests", () => {
    expect(extractForms(starter)[0]!.fields.find((f) => f.name === "guests")).toMatchObject({ min: 1, max: 20 });
  });
  it.each(["1", "20", "4"])("accepts %s", (v) => {
    expect(checkSubmission(form, { guests: v })).toEqual({ ok: true, data: { guests: v } });
  });
  it.each(["0", "-3", "21", "999999999", "2.5", "1.5e3"])("refuses %s with the range", (v) => {
    const check = checkSubmission(form, { guests: v });
    expect(check.ok).toBe(false);
    if (!check.ok && v !== "1.5e3") expect(check).toEqual({ ok: false, field: "guests", reason: "range", min: 1, max: 20 });
  });
  it("checks a minimum or a maximum on its own", () => {
    const low = { ...form, fields: [{ ...guests, max: undefined }] };
    expect(checkSubmission(low, { guests: "0" })).toMatchObject({ ok: false, reason: "range", min: 1 });
    expect(checkSubmission(low, { guests: "5000" }).ok).toBe(true);
  });
  it("only number fields take limits, and min is never above max", () => {
    expect(formFieldSchema.safeParse({ ...guests, type: "text" }).success).toBe(false);
    expect(formFieldSchema.safeParse({ ...guests, min: 30 }).success).toBe(false);
    expect(formFieldSchema.safeParse({ ...guests, min: 1.5 }).success).toBe(false);
    expect(formFieldSchema.safeParse(guests).success).toBe(true);
  });
});

describe("orders from the basket", () => {
  const base = { pages: [{ path: "/", sections: [] }] };
  it("registers the Orders form only when ordering is on", () => {
    expect(scanForms(JSON.stringify({ ...base, ordering: { enabled: true } })).forms.map((f) => f.id)).toEqual(["web-order"]);
    // A site's own form can't take the basket's id (its sold-out flag is the server's alone).
    const own = { type: "form", id: "web-order", kind: "order", heading: { en: "x" }, fields: [{ name: "sold_out", label: { en: "a" }, type: "text" }], submitLabel: { en: "s" }, successMessage: { en: "ok" } };
    expect(scanForms(JSON.stringify({ ...base, pages: [{ path: "/", title: { en: "x" }, sections: [own] }] })).invalid).toEqual(["web-order"]);
    expect(scanForms(JSON.stringify({ ...base, ordering: { enabled: false } })).forms).toEqual([]);
    expect(scanForms(JSON.stringify(base)).forms).toEqual([]);
  });

  it("accepts what the basket sends", () => {
    const check = checkSubmission(ORDER_FORM, { items: "2 × Macchiato\n1 × Breakfast", total: "240 Birr", method: "delivery, telegram", name: "Abebe", address: "Bole", note: "" });
    expect(check.ok).toBe(true);
    expect(checkSubmission(ORDER_FORM, { total: "240 Birr" }).ok).toBe(false);
  });
});
