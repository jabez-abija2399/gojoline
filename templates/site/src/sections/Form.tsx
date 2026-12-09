import { useEffect, useRef, useState, type FormEvent } from "react";
import { SectionTitle } from "../components/SectionTitle";
import { uiText, type UiKey } from "../lib/i18n";
import { useSite } from "../lib/context";
import { publishMeta } from "../lib/meta";
import { dateProblem, rangeHint, rangeProblem, todayIso, wantsFutureDate, withRange } from "../lib/form-range";
import type { FormField, FormSection } from "../lib/types";

/**
 * "confirm": a sign-up list (only an email) waits for the address to confirm from its email.
 * "previewed": the owner tried the form before publishing; nothing was sent, and we say so rather
 * than show the visitor's "thank you" (which would suggest it works already).
 */
type Status = "idle" | "sending" | "sent" | "confirm" | "previewed" | "error" | "tooMany";

const checks: Partial<Record<FormField["type"], { re: RegExp; message: UiKey }>> = {
  email: { re: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, message: "fieldEmail" },
  tel: { re: /^[+\d][\d\s\-()]{5,20}$/, message: "fieldPhone" },
  number: { re: /^-?\d{1,9}(\.\d{1,2})?$/, message: "fieldNumber" },
};

/** Sends answers to Gojoline Cloud; the owner sees them in the dashboard and on Telegram. */
export function Form({ section }: { section: FormSection }) {
  const { text, lang } = useSite();
  const [status, setStatus] = useState<Status>("idle");
  const [errors, setErrors] = useState<Record<string, UiKey>>({});
  const [startedAt] = useState(() => Date.now());
  const formRef = useRef<HTMLFormElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  const [sentTo, setSentTo] = useState("");
  // Today's date for booking fields' `min`, set in the visitor's browser after load: the prerendered
  // page would otherwise keep the day it was published on (and differ from it while hydrating).
  const [today, setToday] = useState<string>();
  useEffect(() => setToday(todayIso()), []);
  // Only an email: a sign-up list, confirmed from the visitor's inbox first (Gojoline's double opt-in).
  const signup = section.fields.length === 1 && section.fields[0]!.type === "email";
  const live = Boolean(publishMeta.dataApiUrl && publishMeta.siteId && publishMeta.siteKey);
  const idPrefix = `f-${section.id}`;

  // "Use another email" brings the form back: focus goes to its email field, not the page.
  const again = useRef(false);
  useEffect(() => {
    if (status === "sent" || status === "confirm" || status === "previewed") doneRef.current?.focus();
    else if (status === "idle" && again.current) {
      again.current = false;
      formRef.current?.querySelector<HTMLElement>(`#${idPrefix}-${section.fields[0]!.name}`)?.focus();
    }
  }, [status, idPrefix, section.fields]);

  function validate(data: FormData): Record<string, UiKey> {
    const found: Record<string, UiKey> = {};
    for (const f of section.fields) {
      const v = String(data.get(f.name) ?? "").trim();
      if (!v) {
        if (f.required) found[f.name] = "fieldRequired";
        continue;
      }
      const c = checks[f.type];
      if (c && !c.re.test(v)) found[f.name] = c.message;
      else {
        const range = rangeProblem(f, v) ?? dateProblem(f, v);
        if (range) found[f.name] = range;
      }
    }
    return found;
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "sending") return;
    const data = new FormData(e.currentTarget);
    const found = validate(data);
    setErrors(found);
    const first = section.fields.find((f) => found[f.name]);
    if (first) {
      formRef.current?.querySelector<HTMLElement>(`#${idPrefix}-${first.name}`)?.focus();
      return;
    }
    if (signup) setSentTo(String(data.get(section.fields[0]!.name) ?? "").trim());
    if (!live) {
      setStatus("previewed");
      return;
    }
    const answers: Record<string, string> = {};
    for (const f of section.fields) answers[f.name] = String(data.get(f.name) ?? "").slice(0, 2000);
    setStatus("sending");
    try {
      const res = await fetch(`${publishMeta.dataApiUrl}/api/public/sites/${publishMeta.siteId}/forms/${section.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Site-Key": publishMeta.siteKey! },
        // _hp is a trap field people never see; _ms is how long the form was open (bots are instant).
        body: JSON.stringify({ answers, lang, _hp: String(data.get("_hp") ?? ""), _ms: Date.now() - startedAt }),
      });
      const answer = res.ok ? ((await res.json().catch(() => ({}))) as { confirm?: boolean }) : null;
      setStatus(!answer ? (signup && res.status === 429 ? "tooMany" : "error") : answer.confirm ? "confirm" : "sent");
    } catch {
      setStatus("error");
    }
  }

  return (
    <section id={section.id} className="section">
      <div className="container-site grid gap-8 md:grid-cols-2">
        <div className="flex flex-col gap-3">
          {section.eyebrow && <p className="eyebrow">{text(section.eyebrow)}</p>}
          <SectionTitle>{text(section.heading)}</SectionTitle>
          {section.intro && <p className="max-w-[60ch] text-muted">{text(section.intro)}</p>}
          {!live && <p className="text-muted">{uiText("formPreview", lang)}</p>}
        </div>
        {status === "confirm" ? (
          <div ref={doneRef} role="status" tabIndex={-1} className="flex flex-col gap-3 rounded-site border border-line bg-primary-soft p-6">
            <p className="text-lg font-semibold">
              {uiText("formConfirmEmail", lang).split("{email}").map((part, i) => (i ? [<strong key={i} className="break-all">{sentTo}</strong>, part] : part))}
            </p>
            <p className="text-muted">{uiText("formConfirmListed", lang)}</p>
            <button type="button" className="btn btn-outline w-fit" onClick={() => {
                again.current = true;
                setStatus("idle");
              }}>
              {uiText("formUseOther", lang)}
            </button>
          </div>
        ) : status === "previewed" ? (
          <div ref={doneRef} role="status" tabIndex={-1} className="flex flex-col gap-3 rounded-site border border-line bg-primary-soft p-6">
            <p className="text-lg font-semibold">{uiText("formPreviewSent", lang)}</p>
            <p className="text-muted">
              {uiText("formPreviewVisitorSees", lang)} {text(section.successMessage)}
            </p>
            <button type="button" className="btn btn-outline w-fit" onClick={() => {
                again.current = true;
                setStatus("idle");
              }}>
              {uiText("formPreviewAgain", lang)}
            </button>
          </div>
        ) : status === "sent" ? (
          <div ref={doneRef} role="status" tabIndex={-1} className="rounded-site border border-line bg-primary-soft p-6 text-lg font-semibold">
            {text(section.successMessage)}
          </div>
        ) : (
          <form ref={formRef} onSubmit={submit} noValidate className="relative flex flex-col gap-4 rounded-site border border-line bg-surface p-6">
            {section.fields.map((f) => {
              const id = `${idPrefix}-${f.name}`;
              const err = errors[f.name];
              const hint = rangeHint(f);
              const described = [hint ? `${id}-hint` : "", err ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;
              const whole = f.type === "number" && (f.min !== undefined || f.max !== undefined);
              const common = {
                id,
                name: f.name,
                "aria-required": f.required || undefined,
                "aria-invalid": err ? true : undefined,
                "aria-describedby": described,
                className: "min-h-11 w-full rounded-site border border-line bg-white px-3 py-2 text-base aria-[invalid=true]:border-2 aria-[invalid=true]:border-current",
              } as const;
              return (
                <div key={f.name} className="flex flex-col gap-1">
                  <label htmlFor={id} className="font-medium">
                    {text(f.label)}
                    {f.required && <span className="text-muted"> ({uiText("required", lang)})</span>}
                  </label>
                  {hint && (
                    <p id={`${id}-hint`} className="text-sm text-muted">
                      {withRange(uiText(hint, lang), f)}
                    </p>
                  )}
                  {f.type === "textarea" ? (
                    <textarea {...common} rows={4} maxLength={2000} />
                  ) : f.type === "select" ? (
                    <select {...common} defaultValue="">
                      <option value="" disabled />
                      {(f.options ?? []).map((o, i) => (
                        <option key={i} value={text(o)}>{text(o)}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      {...common}
                      type={f.type}
                      maxLength={f.type === "number" ? undefined : 300}
                      min={f.type === "number" ? f.min : wantsFutureDate(f) ? today : undefined}
                      max={f.type === "number" ? f.max : undefined}
                      step={whole ? 1 : undefined}
                      autoComplete={f.type === "email" ? "email" : f.type === "tel" ? "tel" : f.name === "name" ? "name" : undefined}
                      inputMode={f.type === "tel" ? "tel" : whole ? "numeric" : f.type === "number" ? "decimal" : undefined}
                    />
                  )}
                  {err && (
                    <p id={`${id}-error`} className="font-medium">
                      {withRange(uiText(err, lang), f)}
                    </p>
                  )}
                </div>
              );
            })}
            <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
              <label>
                Leave empty
                <input name="_hp" tabIndex={-1} autoComplete="off" />
              </label>
            </div>
            {status === "error" && <p role="alert" className="font-medium">{uiText("formError", lang)}</p>}
            {status === "tooMany" && <p role="alert" className="font-medium">{uiText("formTooManyEmail", lang)}</p>}
            <button type="submit" className="btn btn-primary" aria-disabled={status === "sending"}>
              {status === "sending" ? uiText("sending", lang) : text(section.submitLabel)}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
