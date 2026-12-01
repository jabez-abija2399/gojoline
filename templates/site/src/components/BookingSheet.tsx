import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { bookingApi, fetchSlots, placeBooking, type OpenTimes, type PlacedBooking } from "../lib/booking-api";
import { dayParts, ethiopianClock, formatDay, formatDuration, formatTime, standardClock, toMin } from "../lib/booking-time";
import { bookingWords, fill } from "../lib/booking-text";
import { useSite } from "../lib/context";
import { formatPrice } from "../lib/i18n";
import { orderLinks } from "../lib/order-message";
import type { BookingSection, FormSection } from "../lib/types";
import { Icon } from "./Icon";
import { UiIcon } from "./UiIcon";

/* The booking sheet: loaded only when a visitor first opens it, with the booking API code. */

const PHONE = /^[+\d][\d\s\-()]{5,20}$/;
type Field = "name" | "phone" | "note" | "people";
type Phase = "loading" | "choose" | "sending" | "fallback";

export default function BookingSheet({ open, service, section, onClose }: { open: boolean; service: string; section: BookingSection; onClose: () => void }) {
  const { site, lang, text, href } = useSite();
  const w = bookingWords(lang);
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const doneRef = useRef<HTMLParagraphElement>(null);
  const fallbackRef = useRef<HTMLParagraphElement>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [data, setData] = useState<OpenTimes | null>(null);
  const [svc, setSvc] = useState(service);
  const [day, setDay] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [people, setPeople] = useState(1);
  const [details, setDetails] = useState({ name: "", phone: "", note: "" });
  const [errors, setErrors] = useState<Partial<Record<Field | "time", string>>>({});
  const [said, setSaid] = useState("");
  const [placed, setPlaced] = useState<(PlacedBooking & { summary: string; message: string }) | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);

  const load = useCallback(
    async (key: string, keepDay: string | null) => {
      setPhase((p) => (p === "fallback" ? p : "loading"));
      const r = await fetchSlots(key || null);
      if (!r.ok) {
        setPhase("fallback");
        return;
      }
      setData(r.data);
      setSvc(r.data.service);
      setPeople((n) => Math.min(n, r.data.maxPeople));
      const firstOpen = r.data.days.find((d) => d.slots.length > 0)?.date ?? null;
      const next = keepDay && r.data.days.some((d) => d.date === keepDay && d.slots.length) ? keepDay : firstOpen;
      setDay(next);
      setTime(null);
      setPhase("choose");
    },
    [],
  );

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // Open times are fetched each time the sheet opens (they change as others book).
      if (!placed) void load(service, null);
    }
    if (!open && d.open) d.close();
    // Only when it opens or the service asked for changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, service]);

  useEffect(() => {
    if (placed) doneRef.current?.focus();
  }, [placed]);
  useEffect(() => {
    if (phase === "fallback") fallbackRef.current?.focus();
  }, [phase]);

  const current = data?.services.find((s) => s.key === svc);
  const openDay = data?.days.find((d) => d.date === day);
  const slots = (openDay?.slots ?? []).filter((s) => s.left >= people);

  // What changed is said to screen readers: how many times are free on the chosen day.
  useEffect(() => {
    if (phase !== "choose" || !day) return;
    const label = formatDay(day, lang);
    setSaid(slots.length === 0 ? w.noTimes : slots.length === 1 ? fill(w.oneTimeOn, { day: label }) : fill(w.timesOn, { n: slots.length, day: label }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, day, people, data]);

  const close = () => {
    onClose();
    if (placed) setPlaced(null);
    setLinkCopied(false);
  };

  const serviceName = current ? text(current.name) : text(section.heading);
  const links = (message: string) => orderLinks(site.business, message);
  const phone = site.business.phone;
  // A booking form elsewhere on the site, for when online booking can't be used.
  const formHref = (() => {
    for (const p of site.pages) {
      const f = p.sections.find((s): s is FormSection => s.type === "form" && s.kind === "booking");
      if (f) return href(`${p.path}#${f.id}`);
    }
    return null;
  })();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (phase === "sending" || !day) return;
    const found: Partial<Record<Field | "time", string>> = {};
    if (!time) found.time = w.errChoose;
    if (!details.name.trim()) found.name = w.errName;
    if (!PHONE.test(details.phone.trim())) found.phone = w.errPhone;
    setErrors(found);
    const first = (["time", "name", "phone"] as const).find((f) => found[f]);
    if (first) return document.getElementById(`${titleId}-${first}`)?.focus();
    setPhase("sending");
    const r = await placeBooking({ service: svc, date: day, time: time!, people, ...details }, lang);
    if (r.ok) {
      const when = formatTime(toMin(time!), lang);
      const message = [fill(w.msgBooked, { name: text(site.name), service: serviceName, day: formatDay(day, lang), time: when, number: r.number }), `${w.msgPage}: ${r.pageUrl}`, w.msgSent].join("\n");
      setPlaced({ ...r, summary: fill(w.chosen, { service: serviceName, day: formatDay(day, lang), time: when }), message });
      setPhase("choose");
      return;
    }
    if (r.kind === "full") {
      setErrors({ time: w.taken });
      await load(svc, day);
      return requestAnimationFrame(() => document.getElementById(`${titleId}-time`)?.focus());
    }
    if (r.kind === "field") {
      const field = r.field as Field;
      setErrors({ [field]: field === "name" ? w.errName : field === "phone" ? w.errPhone : field === "people" ? w.errPeople : w.errNote });
      setPhase("choose");
      return requestAnimationFrame(() => document.getElementById(`${titleId}-${field}`)?.focus());
    }
    setPhase("fallback");
  }

  const chat = (message: string, primary: boolean) => {
    const l = links(message);
    return (
      <>
        {l.telegram && (
          <a href={l.telegram} target="_blank" rel="noopener" className={`btn ${primary ? "btn-primary" : "btn-outline"}`}>
            <UiIcon name="send" className="size-5" />
            {w.sendTelegram}
          </a>
        )}
        {l.whatsapp && (
          <a href={l.whatsapp} target="_blank" rel="noopener" className={`btn ${primary && !l.telegram ? "btn-primary" : "btn-outline"}`}>
            <Icon name="message" className="size-5" />
            {w.sendWhatsapp}
          </a>
        )}
      </>
    );
  };

  return (
    <dialog ref={ref} className="booking-sheet" aria-labelledby={titleId} onClose={close} onClick={(e) => e.target === e.currentTarget && close()}>
      {open && (
        <div className="booking-sheet-body">
          <div className="flex items-center justify-between gap-3">
            <h2 id={titleId} className="font-heading text-2xl font-bold">
              {w.title}
            </h2>
            <button type="button" className="booking-icon-button" onClick={close} aria-label={w.close}>
              <UiIcon name="x" className="size-5" />
            </button>
          </div>

          {placed ? (
            <div className="booking-done">
              <p ref={doneRef} tabIndex={-1} className="font-semibold focus:outline-none">
                {w.doneTitle}
              </p>
              <p className="booking-number">{placed.number}</p>
              <p>{placed.summary}</p>
              <p className="text-muted">{w.doneBody}</p>
              <a href={placed.trackUrl} className="btn btn-primary">
                {w.openPage}
              </a>
              <button type="button" className="arrow-link justify-self-center" onClick={() => void navigator.clipboard?.writeText(placed.trackUrl).then(() => setLinkCopied(true), () => undefined)}>
                {w.copyLink}
              </button>
              <p role="status" className="text-sm text-muted">
                {linkCopied ? w.linkCopied : ""}
              </p>
              {(links(placed.message).telegram || links(placed.message).whatsapp) && <p className="text-muted">{w.alsoSend}</p>}
              {chat(placed.message, false)}
            </div>
          ) : phase === "fallback" ? (
            <div className="grid gap-3">
              <p ref={fallbackRef} tabIndex={-1} role="alert" className="font-semibold focus:outline-none">
                {w.fallback}
              </p>
              {chat([fill(w.msgAsk, { name: text(site.name), service: serviceName }), w.msgSent].join("\n"), true)}
              {phone && (
                <a className="btn btn-outline" href={`tel:${phone.replace(/[^\d+]/g, "")}`}>
                  {fill(w.call, { phone })}
                </a>
              )}
              {formHref && (
                <a className="arrow-link justify-self-center" href={formHref} onClick={close}>
                  {w.fallbackForm}
                </a>
              )}
            </div>
          ) : (
            <form className="grid gap-5" noValidate onSubmit={(e) => void submit(e)}>
              {data && data.services.length > 1 && (
                <fieldset className="grid gap-2">
                  <legend className="booking-legend">{w.service}</legend>
                  <div className="booking-choices">
                    {data.services.map((s) => (
                      <label key={s.key} className="booking-choice">
                        <input type="radio" name={`${titleId}-service`} checked={svc === s.key} onChange={() => void load(s.key, day)} />
                        <span className="font-semibold">{text(s.name)}</span>
                        <span className="booking-choice-meta text-sm">
                          {formatDuration(s.durationMin, lang)}
                          {s.price ? ` · ${formatPrice(s.price, lang)}` : ""}
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              {data && data.services.length === 1 && current && (
                <p className="font-semibold">
                  {text(current.name)} <span className="font-normal text-muted">· {formatDuration(current.durationMin, lang)}{current.price ? ` · ${formatPrice(current.price, lang)}` : ""}</span>
                </p>
              )}

              {data && data.maxPeople > 1 && (
                <div className="flex items-center justify-between gap-3">
                  <span id={`${titleId}-people`} tabIndex={-1} className="booking-legend focus:outline-none">
                    {w.people}
                  </span>
                  <span role="group" aria-labelledby={`${titleId}-people`} className="booking-stepper">
                    <button type="button" onClick={() => setPeople((n) => Math.max(1, n - 1))} aria-label={w.less} aria-disabled={people <= 1 || undefined}>
                      <UiIcon name="minus" className="size-4" />
                    </button>
                    <span className="tabular-nums" aria-live="polite">
                      {people}
                    </span>
                    <button type="button" onClick={() => setPeople((n) => Math.min(data.maxPeople, n + 1))} aria-label={w.more} aria-disabled={people >= data.maxPeople || undefined}>
                      <UiIcon name="plus" className="size-4" />
                    </button>
                  </span>
                </div>
              )}
              {errors.people && <span className="booking-error">{errors.people}</span>}

              <fieldset className="grid gap-2">
                <legend className="booking-legend">{w.day}</legend>
                <div className="booking-days" aria-busy={phase === "loading" || undefined}>
                  {(data?.days ?? []).map((d) => {
                    const p = dayParts(d.date, lang);
                    const free = d.slots.some((s) => s.left >= people);
                    return (
                      <label key={d.date} className="booking-day" data-off={!free || undefined}>
                        <input type="radio" name={`${titleId}-day`} checked={day === d.date} disabled={!free} onChange={() => {
                            setDay(d.date);
                            setTime(null);
                          }} aria-label={`${formatDay(d.date, lang)}${free ? "" : `, ${d.slots.length || d.full ? w.full : w.closed}`}`} />
                        <span className="text-sm">{p.weekday}</span>
                        <span className="text-xl font-bold tabular-nums">{p.date}</span>
                        <span className="text-xs">{free ? p.month : d.slots.length || d.full ? w.full : w.closed}</span>
                      </label>
                    );
                  })}
                  {!data && Array.from({ length: 7 }, (_, i) => <span key={i} aria-hidden="true" className="booking-day booking-skeleton" />)}
                </div>
              </fieldset>

              <fieldset className="grid gap-2">
                <legend id={`${titleId}-time`} tabIndex={-1} className="booking-legend focus:outline-none">
                  {w.time}
                </legend>
                <div className="booking-slots">
                  {phase === "loading" && <p className="col-span-full text-muted">{w.loading}</p>}
                  {phase !== "loading" && data && !data.days.some((d) => d.slots.length) && <p className="col-span-full">{w.noDays}</p>}
                  {phase !== "loading" && openDay && slots.length === 0 && <p className="col-span-full">{w.noTimes}</p>}
                  {phase !== "loading" &&
                    slots.map((s) => {
                      const min = toMin(s.t);
                      return (
                        <label key={s.t} className="booking-slot">
                          <input type="radio" name={`${titleId}-slot`} checked={time === s.t} onChange={() => setTime(s.t)} aria-label={`${formatTime(min, lang)}${data && data.maxPeople > 1 ? `, ${fill(w.left, { n: s.left })}` : ""}`} />
                          <span className="font-semibold tabular-nums">{standardClock(min)}</span>
                          {lang === "am" && <span className="text-xs">{ethiopianClock(min)}</span>}
                        </label>
                      );
                    })}
                </div>
                {errors.time && <span className="booking-error">{errors.time}</span>}
              </fieldset>
              <p role="status" className="sr-only">
                {said}
              </p>

              <div className="grid gap-3">
                <Field id={`${titleId}-name`} label={w.yourName} error={errors.name}>
                  {(p) => <input {...p} autoComplete="name" maxLength={80} value={details.name} onChange={(e) => setDetails((d) => ({ ...d, name: e.target.value }))} />}
                </Field>
                <Field id={`${titleId}-phone`} label={w.yourPhone} error={errors.phone}>
                  {(p) => <input {...p} type="tel" autoComplete="tel" inputMode="tel" maxLength={22} value={details.phone} onChange={(e) => setDetails((d) => ({ ...d, phone: e.target.value }))} />}
                </Field>
                <Field id={`${titleId}-note`} label={w.note} optional={w.optional} error={errors.note}>
                  {(p) => <input {...p} maxLength={200} value={details.note} onChange={(e) => setDetails((d) => ({ ...d, note: e.target.value }))} />}
                </Field>
              </div>
              <div className="grid gap-2">
                <button type="submit" className="btn btn-primary" aria-disabled={phase === "sending" || !bookingApi() || undefined}>
                  {phase === "sending" ? w.requesting : w.request}
                </button>
                <p className="text-center text-sm text-muted">{w.requestHint}</p>
              </div>
            </form>
          )}
        </div>
      )}
    </dialog>
  );
}

function Field({ id, label, optional, error, children }: { id: string; label: string; optional?: string; error?: string; children: (props: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode }) {
  return (
    <div className="booking-field">
      <label htmlFor={id}>
        {label}
        {optional && <span className="text-muted"> ({optional})</span>}
      </label>
      {children({ id, ...(error ? { "aria-invalid": true as const, "aria-describedby": `${id}-error` } : {}) })}
      {error && (
        <span id={`${id}-error`} className="booking-error">
          {error}
        </span>
      )}
    </div>
  );
}
