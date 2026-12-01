"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ChevronDown, Plus, X } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { format } from "@/lib/i18n/format";
import type { BookingSettings, BookingServiceInput } from "@/lib/bookings/settings";
import type { BookingSetupView } from "@/lib/bookings/setup-view";
import { STEPS } from "@/lib/bookings/steps";
import { ethiopianClock, formatDay, standardClock, toMin, WEEKDAYS, type Weekday } from "@/templates/site/src/lib/booking-time";

type T = Messages["dashboard"]["bookings"]["setup"];
type Ranges = BookingSettings["hours"][Weekday];
type ServiceRow = { id?: string; en: string; am: string; minutes: string; price: string; currency: "ETB" | "USD" };

const card = "flex flex-col gap-5 rounded-2xl border border-line bg-white p-4 sm:p-6";
const input = "min-h-11 w-full min-w-0 rounded-lg border border-line bg-white px-3 text-base aria-[invalid=true]:border-2 aria-[invalid=true]:border-danger";
const small = "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-line px-3 text-sm font-medium hover:bg-sunken";
const chip = "inline-flex min-h-11 items-center rounded-full border border-line px-3.5 text-sm font-medium hover:bg-sunken";

/** "300.5" → 30050 (integer minor units; money is never a float). Empty → null; anything else → NaN. */
export function minorFromMajor(v: string): number | null {
  const s = v.trim().replace(/,/g, "");
  if (!s) return null;
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(s);
  return m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")) : NaN;
}
const majorFromMinor = (n: number) => (n % 100 === 0 ? String(n / 100) : (n / 100).toFixed(2));
const toRow = (s: { id?: string; name: { en?: string; am?: string }; durationMin: number; price?: { amountMinor: number; currency: "ETB" | "USD" } | null }): ServiceRow => ({ id: s.id, en: s.name.en ?? "", am: s.name.am ?? "", minutes: String(s.durationMin), price: s.price ? majorFromMinor(s.price.amountMinor) : "", currency: s.price?.currency ?? "ETB" });
/** A clock as the owner reads it: the Ethiopian reading in Amharic. */
const clock = (hhmm: string, lang: Locale) => (lang === "am" ? ethiopianClock(toMin(hhmm) % 1440) : standardClock(toMin(hhmm) % 1440));
const PRESET_96: Ranges = [{ from: "09:00", to: "18:00" }];
const PRESET_BREAK: Ranges = [{ from: "09:00", to: "12:00" }, { from: "13:00", to: "17:00" }];

/** Where the API's complaint points: a day's row, the services, or a number. */
type Invalid = { day?: Weekday; field?: string; text: string } | null;

/**
 * Bookings setup (Business info), rendered on the server: a compact card while bookings are off,
 * else what can be booked, one row per weekday (open or closed, its hours behind a summary, copy and
 * quick presets), how many at once, and the rest under "More settings". Saved in one go; the live
 * site's open times change at once (no rebuild, no AI).
 */
export function BookingSetupPanel({ t, locale, projectId, initial }: { t: T; locale: Locale; projectId: string; initial: BookingSetupView }) {
  const id = useId();
  const [s, setS] = useState<BookingSettings>(initial.settings);
  const [expanded, setExpanded] = useState(initial.settings.enabled || initial.saved);
  const [rows, setRows] = useState<ServiceRow[]>(initial.services.map(toRow));
  const [editing, setEditing] = useState<Weekday | null>(null);
  const [dayOff, setDayOff] = useState("");
  const [blocked, setBlocked] = useState(initial.blocked);
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState<Invalid>(null);
  const [note, setNote] = useState<{ text: string; alert?: boolean } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const set = <K extends keyof BookingSettings>(k: K, v: BookingSettings[K]) => setS((x) => ({ ...x, [k]: v }));
  const setHours = (d: Weekday, ranges: Ranges) => setS((x) => ({ ...x, hours: { ...x.hours, [d]: ranges } }));
  const num = (v: string) => (v === "" ? NaN : Number(v));
  const openDays = WEEKDAYS.filter((d) => (s.hours[d] ?? []).length > 0);
  const applyToOpen = (ranges: Ranges) => {
    const days = openDays.length ? openDays : (["mon", "tue", "wed", "thu", "fri"] as const);
    setS((x) => ({ ...x, hours: { ...x.hours, ...Object.fromEntries(days.map((d) => [d, ranges])) } }));
  };
  const copyMonday = (days: readonly Weekday[]) => setS((x) => ({ ...x, hours: { ...x.hours, ...Object.fromEntries(days.map((d) => [d, x.hours.mon])) } }));
  const opening = initial.openingHours;
  const fromOpening = () =>
    setS((x) => {
      const hours = { ...x.hours };
      for (const d of WEEKDAYS) {
        const h = opening?.[d];
        if (h === null) hours[d] = [];
        else if (h && toMin(h.open) < toMin(h.close) && toMin(h.open) % 5 === 0 && toMin(h.close) % 5 === 0) hours[d] = [{ from: h.open, to: h.close }];
      }
      return { ...x, hours };
    });

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const services = rows.map((r) => {
      const minor = minorFromMajor(r.price);
      return { ...(r.id ? { id: r.id } : {}), name: { ...(r.en.trim() ? { en: r.en.trim() } : {}), ...(r.am.trim() ? { am: r.am.trim() } : {}) }, durationMin: num(r.minutes), price: minor === null ? null : { amountMinor: minor, currency: r.currency } };
    });
    setBusy(true);
    setNote(null);
    setInvalid(null);
    const res = await fetch(`/api/projects/${projectId}/bookings/settings`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings: s, services }) }).catch(() => null);
    setBusy(false);
    if (res?.ok) {
      const d = (await res.json()) as { services: BookingSetupView["services"] };
      setRows(d.services.map(toRow));
      return setNote({ text: t.saved });
    }
    const body = ((await res?.json().catch(() => ({}))) ?? {}) as { error?: string; reason?: string; path?: string };
    if (body.error === "blocked") return setNote({ text: t.blocked, alert: true });
    if (body.error !== "invalid") return setNote({ text: t.failed, alert: true });
    // Point at what is wrong: the day's row (opened, its first time focused), the services, or the field.
    const path = (body.path ?? "").split(".");
    const reason = (body.reason ?? "") as keyof T["errors"];
    const what = t.errors[reason] ?? t.errors.other;
    if (path[1] === "hours" && (WEEKDAYS as readonly string[]).includes(path[2] ?? "")) {
      const day = path[2] as Weekday;
      setInvalid({ day, text: `${t.days[day]}: ${what}` });
      setEditing(day);
      return requestAnimationFrame(() => document.getElementById(`${id}-${day}-0-from`)?.focus());
    }
    const field = path[0] === "services" ? "services" : (path[1] ?? "");
    setInvalid({ field, text: path[0] === "services" && reason !== "services" ? t.errors.name : what });
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>(`[data-field="${field}"] input, [data-field="${field}"] button, [data-field="${field}"] select`)?.focus());
  }

  async function unblock(phone: string) {
    const res = await fetch(`/api/projects/${projectId}/bookings/blocks`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone: `0${phone}`, on: false }) }).catch(() => null);
    if (res?.ok) setBlocked(((await res.json()) as { blocked: string[] }).blocked);
    else setNote({ text: t.failed, alert: true });
  }

  const notice = !initial.live ? t.notLive : !initial.onSite ? t.notOnSite : null;
  const header = (
    <div className="flex flex-col gap-1">
      <h2 id={`${id}-title`} className="text-base font-semibold">{expanded ? t.title : t.compact}</h2>
      <p className="text-ink-muted">{expanded ? t.intro : t.compactBody}</p>
    </div>
  );
  const enabledSwitch = (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
      <input
        type="checkbox"
        role="switch"
        className="size-5"
        checked={s.enabled}
        onChange={(e) => {
          set("enabled", e.target.checked);
          if (e.target.checked) setExpanded(true);
        }}
      />
      {t.on}
    </label>
  );

  // Bookings off and never set up: a compact card, the same size before and after the page loads.
  if (!expanded)
    return (
      <section aria-labelledby={`${id}-title`} className={card}>
        {header}
        {notice && <p className="rounded-xl bg-sunken p-3">{notice}</p>}
        {enabledSwitch}
      </section>
    );

  const unitField = (field: string, label: string, unit: string, value: number, onChange: (n: number) => void, min: number, max: number, hint?: string) => (
    <div data-field={field} className="flex flex-col gap-1.5">
      <label htmlFor={`${id}-${field}`} className="font-medium">{label}</label>
      {hint && <span id={`${id}-${field}-hint`} className="text-sm text-ink-muted">{hint}</span>}
      <span className="flex items-center gap-2">
        <input id={`${id}-${field}`} type="number" inputMode="numeric" min={min} max={max} value={Number.isNaN(value) ? "" : value} aria-describedby={hint ? `${id}-${field}-hint` : undefined} aria-invalid={invalid?.field === field || undefined} onChange={(e) => onChange(num(e.target.value))} className={`${input} max-w-28`} />
        <span className="text-ink-muted">{unit}</span>
      </span>
    </div>
  );

  return (
    <section aria-labelledby={`${id}-title`} className={card}>
      {header}
      {notice && <p className="rounded-xl bg-sunken p-3">{notice}</p>}
      <form ref={formRef} className="flex flex-col gap-6" onSubmit={(e) => void save(e)} noValidate>
        {enabledSwitch}

        <fieldset data-field="services" className="flex flex-col gap-3">
          <legend className="font-semibold">{t.services}</legend>
          <p className="text-sm text-ink-muted">{t.servicesHint}</p>
          {rows.length === 0 && initial.suggestions.length > 0 && (
            <button type="button" className={`${small} self-start`} onClick={() => setRows(initial.suggestions.map((x: BookingServiceInput) => toRow(x)))}>
              {format(t.fromSite, { n: initial.suggestions.length })}
            </button>
          )}
          {rows.length === 0 && <p className="text-sm">{t.noServices}</p>}
          <ul className="flex flex-col gap-3">
            {rows.map((r, i) => {
              const upd = (p: Partial<ServiceRow>) => setRows(rows.map((x, j) => (j === i ? { ...x, ...p } : x)));
              const name = r.en || r.am || String(i + 1);
              return (
                <li key={i} className="grid grid-cols-2 gap-2 rounded-xl border border-line p-3 sm:grid-cols-[1fr_1fr_7rem_8rem_auto] sm:items-end">
                  <label className="col-span-2 flex flex-col gap-1 text-sm font-medium sm:col-span-1">
                    {t.serviceName}
                    <input lang="en" className={input} maxLength={60} value={r.en} aria-invalid={invalid?.field === "services" && !r.en && !r.am ? true : undefined} onChange={(e) => upd({ en: e.target.value })} />
                  </label>
                  <label className="col-span-2 flex flex-col gap-1 text-sm font-medium sm:col-span-1">
                    {t.serviceNameAm}
                    <input lang="am" className={input} maxLength={60} value={r.am} onChange={(e) => upd({ am: e.target.value })} />
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-medium">
                    {t.duration}
                    <span className="flex items-center gap-1.5">
                      <input type="number" inputMode="numeric" min={5} max={480} step={5} className={input} value={r.minutes} onChange={(e) => upd({ minutes: e.target.value })} />
                      <span className="font-normal text-ink-muted">{t.minutes}</span>
                    </span>
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-medium">
                    <span>
                      {t.price} <span className="font-normal text-ink-muted">({t.optional})</span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      <input inputMode="decimal" className={input} value={r.price} onChange={(e) => upd({ price: e.target.value })} />
                      <span className="font-normal text-ink-muted">{r.currency === "ETB" ? t.birr : "USD"}</span>
                    </span>
                  </label>
                  <button type="button" className={`${small} col-span-2 sm:col-span-1`} onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={format(t.removeService, { name })}>
                    <X aria-hidden="true" className="size-4" />
                  </button>
                </li>
              );
            })}
          </ul>
          {rows.length < 30 && (
            <button type="button" className={`${small} self-start`} onClick={() => setRows([...rows, { en: "", am: "", minutes: "30", price: "", currency: "ETB" }])}>
              <Plus aria-hidden="true" className="size-4" />
              {t.addService}
            </button>
          )}
        </fieldset>

        <fieldset className="flex flex-col gap-3">
          <legend className="font-semibold">{t.hours}</legend>
          <p className="text-sm text-ink-muted">{t.hoursHint}</p>
          <div role="group" aria-label={t.presets} className="flex flex-wrap gap-2">
            <button type="button" className={chip} onClick={() => applyToOpen(PRESET_96)}>{t.preset96}</button>
            <button type="button" className={chip} onClick={() => applyToOpen(PRESET_BREAK)}>{t.presetBreak}</button>
            {opening && Object.keys(opening).length > 0 && <button type="button" className={chip} onClick={fromOpening}>{t.presetOpening}</button>}
          </div>
          <ul className="flex flex-col divide-y divide-line rounded-xl border border-line">
            {WEEKDAYS.map((d) => {
              const ranges = s.hours[d] ?? [];
              const isOpen = ranges.length > 0;
              const bad = invalid?.day === d;
              const summary = ranges.map((r) => `${clock(r.from, locale)} – ${clock(r.to, locale)}`).join(", ");
              return (
                <li key={d} className="flex flex-col gap-2 p-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="w-24 shrink-0 font-medium">{t.days[d]}</span>
                    <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                      <input type="checkbox" role="switch" className="size-5" checked={isOpen} aria-label={format(t.dayOpen, { day: t.days[d] })} onChange={(e) => setHours(d, e.target.checked ? (s.hours.mon?.length && d !== "mon" ? s.hours.mon : PRESET_96) : [])} />
                      <span aria-hidden="true">{isOpen ? t.open : t.closed}</span>
                    </label>
                    {isOpen && (
                      <button type="button" aria-expanded={editing === d} aria-controls={`${id}-${d}-edit`} onClick={() => setEditing(editing === d ? null : d)} className="inline-flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg px-2 text-start text-sm hover:bg-sunken">
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                          <span className="sr-only">{format(t.editHours, { day: t.days[d] })}: </span>
                          {summary}
                        </span>
                        <ChevronDown aria-hidden="true" className={`size-4 shrink-0 transition-transform ${editing === d ? "rotate-180" : ""}`} />
                      </button>
                    )}
                  </div>
                  {bad && (
                    <p id={`${id}-${d}-error`} role="alert" className="text-sm font-semibold text-danger">
                      {invalid.text}
                    </p>
                  )}
                  {isOpen && editing === d && (
                    <div id={`${id}-${d}-edit`} className="flex flex-col gap-3">
                      {ranges.map((r, i) => (
                        <div key={i} className="flex flex-wrap items-start gap-2">
                          <TimeField id={`${id}-${d}-${i}-from`} label={`${t.days[d]} ${t.from}`} value={r.from} lang={locale} invalid={bad} describedBy={bad ? `${id}-${d}-error` : undefined} onChange={(v) => setHours(d, ranges.map((x, j) => (j === i ? { ...x, from: v } : x)))} />
                          <span aria-hidden="true" className="pt-2.5">–</span>
                          <TimeField id={`${id}-${d}-${i}-to`} label={`${t.days[d]} ${t.to}`} value={r.to === "24:00" ? "23:59" : r.to} lang={locale} invalid={bad} onChange={(v) => setHours(d, ranges.map((x, j) => (j === i ? { ...x, to: v === "23:59" ? "24:00" : v } : x)))} />
                          {i > 0 && (
                            <button type="button" className={small} onClick={() => setHours(d, ranges.filter((_, j) => j !== i))} aria-label={format(t.removeRange, { day: t.days[d], from: clock(r.from, locale), to: clock(r.to, locale) })}>
                              <span aria-hidden="true">{t.removeBreak}</span>
                            </button>
                          )}
                        </div>
                      ))}
                      {ranges.length < 4 && (
                        <button type="button" className={`${small} self-start`} onClick={() => setHours(d, [...ranges, { from: "13:00", to: "17:00" }])}>
                          <Plus aria-hidden="true" className="size-4" />
                          {t.addBreak}
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={small} onClick={() => copyMonday(["tue", "wed", "thu", "fri"])}>{t.copyWeekdays}</button>
            <button type="button" className={small} onClick={() => copyMonday(["tue", "wed", "thu", "fri", "sat", "sun"])}>{t.copyAll}</button>
          </div>
        </fieldset>

        {unitField("capacity", t.capacity, "", s.capacity, (n) => set("capacity", n), 1, 50, t.capacityHint)}

        <details className="rounded-xl border border-line">
          <summary className="flex min-h-11 cursor-pointer items-center px-3 font-semibold">{t.more}</summary>
          <div className="grid gap-4 p-3 sm:grid-cols-2">
            <div data-field="stepMin" className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-step`} className="font-medium">{t.step}</label>
              <select id={`${id}-step`} className={`${input} max-w-40`} value={s.stepMin} onChange={(e) => set("stepMin", Number(e.target.value))}>
                {STEPS.map((n) => (
                  <option key={n} value={n}>{format(t.stepN, { n })}</option>
                ))}
              </select>
            </div>
            {unitField("maxPeople", t.maxPeople, "", s.maxPeople, (n) => set("maxPeople", n), 1, 20)}
            {unitField("leadHours", t.lead, t.leadUnit, s.leadHours, (n) => set("leadHours", n), 0, 168)}
            {unitField("horizonDays", t.horizon, t.horizonUnit, s.horizonDays, (n) => set("horizonDays", n), 1, 90)}
            {unitField("cancelHours", t.cancelHours, t.cancelUnit, s.cancelHours, (n) => set("cancelHours", n), 0, 168)}
            {unitField("holdHours", t.holdHours, t.holdUnit, s.holdHours, (n) => set("holdHours", n), 2, 72, t.holdHint)}
            <fieldset className="flex flex-col gap-3 sm:col-span-2">
              <legend className="font-medium">{t.daysOff}</legend>
              {s.daysOff.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {[...s.daysOff].sort().map((d) => (
                    <li key={d} className="inline-flex items-center gap-1 rounded-full border border-line ps-3">
                      <span>{formatDay(d, locale)}</span>
                      <button type="button" className="inline-flex size-11 items-center justify-center rounded-full hover:bg-sunken" onClick={() => set("daysOff", s.daysOff.filter((x) => x !== d))} aria-label={format(t.removeDayOff, { day: formatDay(d, locale) })}>
                        <X aria-hidden="true" className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor={`${id}-dayoff`}>{t.addDayOff}</label>
                <input id={`${id}-dayoff`} type="date" className={`${input} w-44 flex-none`} value={dayOff} onChange={(e) => setDayOff(e.target.value)} />
                <button
                  type="button"
                  className={small}
                  onClick={() => {
                    if (dayOff && !s.daysOff.includes(dayOff) && s.daysOff.length < 60) set("daysOff", [...s.daysOff, dayOff]);
                    setDayOff("");
                  }}
                >
                  <Plus aria-hidden="true" className="size-4" />
                  {t.addDayOff}
                </button>
              </div>
            </fieldset>
            {blocked.length > 0 && (
              <div className="flex flex-col gap-2 sm:col-span-2">
                <p className="font-medium">{t.blockedTitle}</p>
                <p className="text-sm text-ink-muted">{t.blockedHint}</p>
                <ul className="flex flex-wrap gap-2">
                  {blocked.map((p) => (
                    <li key={p} className="inline-flex items-center gap-1 rounded-full border border-line ps-3">
                      <span className="tabular-nums">0{p}</span>
                      <button type="button" className="inline-flex size-11 items-center justify-center rounded-full hover:bg-sunken" onClick={() => void unblock(p)} aria-label={format(t.unblock, { phone: `0${p}` })}>
                        <X aria-hidden="true" className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </details>

        <div className="flex flex-col gap-2">
          {invalid && !invalid.day && (
            <p role="alert" className="font-semibold text-danger">
              {format(t.invalid, { what: invalid.text })}
            </p>
          )}
          <button type="submit" aria-disabled={busy || undefined} className="inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-ink px-5 text-sm font-semibold text-white hover:bg-ink-hover aria-disabled:opacity-60 sm:w-fit">
            {busy ? t.saving : t.save}
          </button>
          <p role={note?.alert ? "alert" : "status"} className={note?.alert ? "text-danger" : "text-ink-muted"}>{note?.text}</p>
        </div>
      </form>
    </section>
  );
}

/** A time input that keeps to its row on phones; in Amharic the Ethiopian reading under it. */
function TimeField({ id, label, value, lang, invalid, describedBy, onChange }: { id: string; label: string; value: string; lang: Locale; invalid?: boolean; describedBy?: string; onChange: (v: string) => void }): ReactNode {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:w-36 sm:flex-none">
      <label className="sr-only" htmlFor={id}>{label}</label>
      <input id={id} type="time" step={300} className={input} value={value} aria-invalid={invalid || undefined} aria-describedby={describedBy} onChange={(e) => onChange(e.target.value)} />
      {lang === "am" && /^\d\d:\d\d$/.test(value) && <span className="text-sm text-ink-muted">{clock(value, lang)}</span>}
    </span>
  );
}
