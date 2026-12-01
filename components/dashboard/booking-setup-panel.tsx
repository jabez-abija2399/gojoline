"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { format } from "@/lib/i18n/format";
import type { BookingSettings, BookingServiceInput } from "@/lib/bookings/settings";
import { STEPS } from "@/lib/bookings/steps";
import { formatDay, WEEKDAYS, type Weekday } from "@/templates/site/src/lib/booking-time";

type T = Messages["dashboard"]["bookings"]["setup"];
type ServiceRow = { id?: string; en: string; am: string; minutes: string; price: string; currency: "ETB" | "USD" };
interface Loaded {
  settings: BookingSettings;
  services: { key: string; name: { en?: string; am?: string }; durationMin: number; price: { amountMinor: number; currency: "ETB" | "USD" } | null }[];
  live: boolean;
  onSite: boolean;
  suggestions: BookingServiceInput[];
}

const card = "flex flex-col gap-5 rounded-2xl border border-line bg-white p-4 sm:p-6";
const input = "min-h-11 w-full rounded-lg border border-line bg-white px-3 text-base";
const small = "inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line px-3 text-sm font-medium hover:bg-sunken";

/** "300.5" → 30050 (integer minor units; money is never a float). Empty → null; anything else → NaN. */
export function minorFromMajor(v: string): number | null {
  const s = v.trim().replace(/,/g, "");
  if (!s) return null;
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(s);
  return m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")) : NaN;
}
const majorFromMinor = (n: number) => (n % 100 === 0 ? String(n / 100) : (n / 100).toFixed(2));
const toRow = (s: { id?: string; name: { en?: string; am?: string }; durationMin: number; price?: { amountMinor: number; currency: "ETB" | "USD" } | null }): ServiceRow => ({ id: s.id, en: s.name.en ?? "", am: s.name.am ?? "", minutes: String(s.durationMin), price: s.price ? majorFromMinor(s.price.amountMinor) : "", currency: s.price?.currency ?? "ETB" });

/**
 * Bookings setup (Business info): on/off, what can be booked, weekly hours (several ranges a day),
 * the step between times, how many at once, lead time, how far ahead, the cancel cut-off and days
 * off. Saved in one go; the live site's open times change at once (no rebuild, no AI).
 */
export function BookingSetupPanel({ t, locale, projectId }: { t: T; locale: Locale; projectId: string }) {
  const id = useId();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [s, setS] = useState<BookingSettings | null>(null);
  const [rows, setRows] = useState<ServiceRow[]>([]);
  const [dayOff, setDayOff] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; alert?: boolean } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/projects/${projectId}/bookings/settings`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("load"))))
      .then((d: Loaded) => {
        if (cancelled) return;
        setLoaded(d);
        setS(d.settings);
        setRows(d.services.map(toRow));
        setError(false);
      })
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [projectId, attempt]);

  if (error)
    return (
      <section aria-labelledby={`${id}-title`} className={card}>
        <h2 id={`${id}-title`} className="text-base font-semibold">{t.title}</h2>
        <div role="alert" className="flex flex-col items-start gap-3">
          <p>{t.loadFailed}</p>
          <button type="button" className={small} onClick={() => setAttempt((a) => a + 1)}>{t.retry}</button>
        </div>
      </section>
    );
  if (!loaded || !s)
    return (
      <section aria-labelledby={`${id}-title`} aria-busy="true" className={card}>
        <h2 id={`${id}-title`} className="text-base font-semibold">{t.title}</h2>
        <div aria-hidden="true" className="h-64 animate-pulse rounded-xl bg-sunken" />
      </section>
    );

  const set = <K extends keyof BookingSettings>(k: K, v: BookingSettings[K]) => setS({ ...s, [k]: v });
  const setHours = (d: Weekday, ranges: BookingSettings["hours"][Weekday]) => set("hours", { ...s.hours, [d]: ranges });
  const num = (v: string) => (v === "" ? NaN : Number(v));

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy || !s) return;
    const services = rows.map((r) => {
      const minor = minorFromMajor(r.price);
      return { ...(r.id ? { id: r.id } : {}), name: { ...(r.en.trim() ? { en: r.en.trim() } : {}), ...(r.am.trim() ? { am: r.am.trim() } : {}) }, durationMin: num(r.minutes), price: minor === null ? null : { amountMinor: minor, currency: r.currency } };
    });
    setBusy(true);
    setNote(null);
    const res = await fetch(`/api/projects/${projectId}/bookings/settings`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings: s, services }) }).catch(() => null);
    setBusy(false);
    if (res?.ok) {
      const d = (await res.json()) as Pick<Loaded, "services">;
      setRows(d.services.map(toRow));
      return setNote({ text: t.saved });
    }
    const body = ((await res?.json().catch(() => ({}))) ?? {}) as { error?: string; reason?: string; path?: string };
    if (body.error === "blocked") return setNote({ text: t.blocked, alert: true });
    if (body.error === "invalid") {
      const key = (body.path?.startsWith("services") && body.reason !== "services" ? (body.reason === "name" ? "name" : "other") : body.reason) as keyof T["errors"];
      return setNote({ text: format(t.invalid, { what: t.errors[key] ?? t.errors.other }), alert: true });
    }
    setNote({ text: t.failed, alert: true });
  }

  const field = (label: string, value: number, onChange: (n: number) => void, min: number, max: number, hint?: string) => (
    <label className="flex flex-col gap-1.5">
      <span className="font-medium">{label}</span>
      {hint && <span className="text-sm text-ink-muted">{hint}</span>}
      <input type="number" inputMode="numeric" min={min} max={max} value={Number.isNaN(value) ? "" : value} onChange={(e) => onChange(num(e.target.value))} className={`${input} max-w-40`} />
    </label>
  );

  return (
    <section aria-labelledby={`${id}-title`} className={card}>
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-title`} className="text-base font-semibold">{t.title}</h2>
        <p className="text-ink-muted">{t.intro}</p>
      </div>
      {!loaded.live ? <p className="rounded-xl bg-sunken p-3">{t.notLive}</p> : !loaded.onSite && <p className="rounded-xl bg-sunken p-3">{t.notOnSite}</p>}
      <form className="flex flex-col gap-6" onSubmit={(e) => void save(e)} noValidate>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
          <input type="checkbox" className="size-5" checked={s.enabled} onChange={(e) => set("enabled", e.target.checked)} />
          {t.on}
        </label>

        <fieldset className="flex flex-col gap-3">
          <legend className="font-semibold">{t.services}</legend>
          <p className="text-sm text-ink-muted">{t.servicesHint}</p>
          {rows.length === 0 && loaded.suggestions.length > 0 && (
            <button type="button" className={`${small} self-start`} onClick={() => setRows(loaded.suggestions.map(toRow))}>
              {format(t.fromSite, { n: loaded.suggestions.length })}
            </button>
          )}
          {rows.length === 0 && <p className="text-sm">{t.noServices}</p>}
          <ul className="flex flex-col gap-3">
            {rows.map((r, i) => {
              const upd = (p: Partial<ServiceRow>) => setRows(rows.map((x, j) => (j === i ? { ...x, ...p } : x)));
              const name = r.en || r.am || String(i + 1);
              return (
                <li key={i} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-[1fr_1fr_6rem_8rem_auto] sm:items-end">
                  <label className="flex flex-col gap-1 text-sm font-medium">
                    {t.serviceName}
                    <input lang="en" className={input} maxLength={60} value={r.en} onChange={(e) => upd({ en: e.target.value })} />
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-medium">
                    {t.serviceNameAm}
                    <input lang="am" className={input} maxLength={60} value={r.am} onChange={(e) => upd({ am: e.target.value })} />
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-medium">
                    {t.duration}
                    <input type="number" inputMode="numeric" min={5} max={480} step={5} className={input} value={r.minutes} onChange={(e) => upd({ minutes: e.target.value })} />
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-medium">
                    <span>
                      {t.price} <span className="font-normal text-ink-muted">({t.optional})</span>
                    </span>
                    <input inputMode="decimal" className={input} value={r.price} onChange={(e) => upd({ price: e.target.value })} />
                  </label>
                  <button type="button" className={`${small} justify-center`} onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={format(t.removeService, { name })}>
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
          <ul className="flex flex-col divide-y divide-line">
            {WEEKDAYS.map((d) => {
              const ranges = s.hours[d] ?? [];
              return (
                <li key={d} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start">
                  <span className="w-28 shrink-0 pt-2 font-medium">{t.days[d]}</span>
                  <div className="flex flex-1 flex-col gap-2">
                    {ranges.length === 0 && <span className="pt-2 text-ink-muted">{t.closed}</span>}
                    {ranges.map((r, i) => (
                      <div key={i} className="flex flex-wrap items-center gap-2">
                        <label className="sr-only" htmlFor={`${id}-${d}-${i}-from`}>{`${t.days[d]} ${t.from}`}</label>
                        <input id={`${id}-${d}-${i}-from`} type="time" step={300} className={`${input} w-32`} value={r.from} onChange={(e) => setHours(d, ranges.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))} />
                        <span aria-hidden="true">–</span>
                        <label className="sr-only" htmlFor={`${id}-${d}-${i}-to`}>{`${t.days[d]} ${t.to}`}</label>
                        <input id={`${id}-${d}-${i}-to`} type="time" step={300} className={`${input} w-32`} value={r.to === "24:00" ? "23:59" : r.to} onChange={(e) => setHours(d, ranges.map((x, j) => (j === i ? { ...x, to: e.target.value === "23:59" ? "24:00" : e.target.value } : x)))} />
                        <button type="button" className={small} onClick={() => setHours(d, ranges.filter((_, j) => j !== i))} aria-label={format(t.removeRange, { day: t.days[d], from: r.from, to: r.to })}>
                          <X aria-hidden="true" className="size-4" />
                        </button>
                      </div>
                    ))}
                    {ranges.length < 4 && (
                      <button type="button" className={`${small} self-start`} onClick={() => setHours(d, [...ranges, ranges.length ? { from: "13:00", to: "17:00" } : { from: "09:00", to: "17:00" }])}>
                        <Plus aria-hidden="true" className="size-4" />
                        <span>
                          {t.addRange}
                          <span className="sr-only"> · {t.days[d]}</span>
                        </span>
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="font-medium">{t.step}</span>
            <select className={`${input} max-w-40`} value={s.stepMin} onChange={(e) => set("stepMin", Number(e.target.value))}>
              {STEPS.map((n) => (
                <option key={n} value={n}>{format(t.stepN, { n })}</option>
              ))}
            </select>
          </label>
          {field(t.capacity, s.capacity, (n) => set("capacity", n), 1, 50, t.capacityHint)}
          {field(t.maxPeople, s.maxPeople, (n) => set("maxPeople", n), 1, 20)}
          {field(t.lead, s.leadHours, (n) => set("leadHours", n), 0, 168)}
          {field(t.horizon, s.horizonDays, (n) => set("horizonDays", n), 1, 90)}
          {field(t.cancelHours, s.cancelHours, (n) => set("cancelHours", n), 0, 168)}
        </div>

        <fieldset className="flex flex-col gap-3">
          <legend className="font-semibold">{t.daysOff}</legend>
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
            <input id={`${id}-dayoff`} type="date" className={`${input} w-44`} value={dayOff} onChange={(e) => setDayOff(e.target.value)} />
            <button type="button" className={small} onClick={() => {
              if (dayOff && !s.daysOff.includes(dayOff) && s.daysOff.length < 60) set("daysOff", [...s.daysOff, dayOff]);
              setDayOff("");
            }}>
              <Plus aria-hidden="true" className="size-4" />
              {t.addDayOff}
            </button>
          </div>
        </fieldset>

        <div className="flex flex-col items-start gap-2">
          <button type="submit" aria-disabled={busy || undefined} className="inline-flex min-h-11 items-center rounded-lg bg-ink px-5 text-sm font-semibold text-white hover:bg-ink-hover aria-disabled:opacity-60">
            {busy ? t.saving : t.save}
          </button>
          <p role={note?.alert ? "alert" : "status"} className={note?.alert ? "text-danger" : "text-ink-muted"}>{note?.text}</p>
        </div>
      </form>
    </section>
  );
}
