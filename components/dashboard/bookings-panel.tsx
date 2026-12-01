"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronRight, Phone } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { format } from "@/lib/i18n/format";
import { itemPrice } from "@/lib/availability/price";
import { phoneLinks } from "@/lib/dashboard/phone";
import type { OwnerBookingJson, OwnerBookingList } from "@/lib/bookings/owner";
import { addDays, addisDate, formatDay, formatTime, timeLines, toMin } from "@/templates/site/src/lib/booking-time";
import { Confirm, Modal } from "./dialog";

type T = Messages["dashboard"]["bookings"];
type View = keyof T["views"];
type Action = OwnerBookingJson["actions"][number];
interface Event {
  at: string;
  actor: keyof T["actors"];
  kind: keyof T["kinds"];
}

const VIEWS: View[] = ["upcoming", "today", "waiting", "past", "cancelled", "all"];
const chip = "inline-flex min-h-11 shrink-0 items-center rounded-full border px-3.5 text-sm font-medium transition-colors lg:min-h-9";
const button = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-semibold";
const say = (t: { en?: string; am?: string }, lang: Locale) => t[lang] || t.en || t.am || "";
/** "Monday 7 December, 3:00 PM (9 ሰዓት ከሰዓት)": Addis time, with the Ethiopian clock in Amharic. */
const when = (b: Pick<OwnerBookingJson, "date" | "time">, lang: Locale) => `${formatDay(b.date, lang)}, ${formatTime(toMin(b.time), lang)}`;

/**
 * Bookings from the live site: coming ones first (today, to confirm, past, cancelled, all), each
 * opening for its time, service, people and contact, with Confirm / Done / Didn't come / Cancel
 * (cancel asks first). Rendered only once the site has had a booking, with its first page from the
 * server (nothing loads or moves on arrival).
 */
export function BookingsPanel({ t, locale, projectId, initial }: { t: T; locale: Locale; projectId: string; initial: OwnerBookingList }) {
  const [view, setView] = useState<View>("upcoming");
  const [list, setList] = useState(initial.bookings);
  const [refused, setRefused] = useState(initial.refused);
  const [askPhone, setAskPhone] = useState<"cancel_phone" | "block" | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const first = useRef(true);
  const actionsRef = useRef<HTMLDivElement>(null);
  const noteRef = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState<{ booking: OwnerBookingJson; events: Event[] } | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState<{ text: string; alert?: boolean } | null>(null);
  // "Today" as Addis Ababa reads it, fixed for this view (day headings).
  const [today] = useState(() => addisDate(Date.now()));

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetch(`/api/projects/${projectId}/bookings?view=${view}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("load"))))
      .then((d: OwnerBookingList) => {
        if (cancelled) return;
        setError(false);
        setList(d.bookings);
        setRefused(d.refused);
      })
      .catch(() => !cancelled && setError(true))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [projectId, view, attempt]);

  async function load(number: string) {
    const r = await fetch(`/api/projects/${projectId}/bookings/${encodeURIComponent(number)}`).catch(() => null);
    if (!r?.ok) return false;
    const d = (await r.json()) as { booking: OwnerBookingJson; events: Event[] };
    setOpen(d);
    setList((l) => l.map((b) => (b.number === number ? d.booking : b)));
    return true;
  }

  async function act(action: Action) {
    if (!open || busy) return;
    const number = open.booking.number;
    setBusy(action);
    setNote(null);
    const res = await fetch(`/api/projects/${projectId}/bookings/${encodeURIComponent(number)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) }).catch(() => null);
    setBusy(null);
    setAsking(false);
    if (res?.ok) {
      await load(number);
      setNote({ text: format(t.saved[action], { number }) });
    } else if (res?.status === 409 && (await load(number))) setNote({ text: t.changed, alert: true });
    else setNote({ text: t.failed, alert: true });
    // Focus moves on to the next action, else the note.
    setTimeout(() => (actionsRef.current?.querySelector<HTMLElement>("button") ?? noteRef.current)?.focus(), 60);
  }

  /** Against a flood: every open request from this booking's phone cancelled (and, with block, the phone kept out). */
  async function phoneAction() {
    if (!open || !askPhone || busy) return;
    const number = open.booking.number;
    const action = askPhone;
    setBusy("cancel");
    const res = await fetch(`/api/projects/${projectId}/bookings/${encodeURIComponent(number)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) }).catch(() => null);
    setBusy(null);
    setAskPhone(null);
    if (!res?.ok) return setNote({ text: t.failed, alert: true });
    const d = (await res.json()) as { cancelled: number };
    await load(number);
    setAttempt((a) => a + 1);
    setNote({ text: format(action === "block" ? t.blocked : t.cancelledPhone, { n: d.cancelled }) });
  }

  /** Confirm straight from the list (a request's row), with what happened said aloud. */
  async function quickConfirm(number: string) {
    if (busy) return;
    setBusy("confirm");
    const res = await fetch(`/api/projects/${projectId}/bookings/${encodeURIComponent(number)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "confirm" }) }).catch(() => null);
    setBusy(null);
    if (res?.ok) {
      const d = (await res.json()) as { booking: OwnerBookingJson };
      setList((l) => l.map((x) => (x.number === number ? d.booking : x)));
      setNote({ text: format(t.saved.confirm, { number }) });
    } else setNote({ text: res?.status === 409 ? t.changed : t.failed, alert: true });
  }

  const dayHeading = (d: string) => (d === today ? t.today : d === addDays(today, 1) ? t.tomorrow : formatDay(d, locale));
  // Rows under their day (list order is already by time).
  const days: { date: string; items: OwnerBookingJson[] }[] = [];
  for (const x of list) {
    const last = days.at(-1);
    if (last?.date === x.date) last.items.push(x);
    else days.push({ date: x.date, items: [x] });
  }
  const stamp = new Intl.DateTimeFormat(locale === "am" ? "am-ET" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Addis_Ababa" });
  const b = open?.booking;

  return (
    <section aria-labelledby="dash-bookings-title" aria-busy={loading || undefined} className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-4 sm:p-6">
      <h2 id="dash-bookings-title" className="text-base font-semibold">{t.title}</h2>
      <p className="text-ink-muted">{t.intro}</p>
      <div role="group" aria-label={t.viewLabel} className="chips-scroll -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
        {VIEWS.map((v) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`${chip} ${view === v ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:bg-sunken"}`}>
            {t.views[v]}
          </button>
        ))}
      </div>
      {refused > 0 && (
        <p className="flex items-start gap-2 rounded-xl border border-warning p-3 text-sm">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {format(t.refused, { n: refused })}
        </p>
      )}
      <p role={note?.alert ? "alert" : "status"} className={note?.alert ? "text-danger" : "sr-only"}>{note?.text}</p>
      {error ? (
        // The views stay above, so another one can be tried.
        <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-line p-4">
          <p>{t.loadFailed}</p>
          <button type="button" onClick={() => setAttempt((a) => a + 1)} className={`${button} border border-line font-medium`}>{t.retry}</button>
        </div>
      ) : list.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-line p-4">
          <p className="text-ink-muted">{t.emptyViews[view]}</p>
          {view !== "all" && <button type="button" onClick={() => setView("all")} className={`${button} border border-line font-medium`}>{t.showAll}</button>}
        </div>
      ) : (
        <div className={`flex flex-col transition-opacity ${loading ? "opacity-60" : ""}`}>
          {days.map((group) => (
            <section key={group.date} aria-label={dayHeading(group.date)}>
              {/* The day stays in view while its bookings scroll under it. */}
              <h3 className="sticky top-0 z-10 border-b border-line bg-white py-2 text-sm font-semibold text-ink-muted">{dayHeading(group.date)}</h3>
              <ul className="flex flex-col divide-y divide-line">
                {group.items.map((x) => {
                  const tl = timeLines(toMin(x.time), locale);
                  const call = x.status === "requested" && x.phone ? phoneLinks(x.phone) : null;
                  return (
                    <li key={x.number} className={`flex flex-wrap items-center gap-x-2 gap-y-1 py-2 ${x.status === "requested" ? "border-s-4 border-s-coral ps-3" : ""}`}>
                      <button type="button" onClick={() => void load(x.number).then((ok) => !ok && setNote({ text: t.failed, alert: true }))} className="flex min-h-14 min-w-0 flex-1 basis-56 items-center gap-3 rounded-lg text-start hover:bg-sunken">
                        <span className="w-24 shrink-0">
                          <span className="block font-semibold tabular-nums">{tl.main}</span>
                          {tl.sub && <span className="block text-sm text-ink-muted">{tl.sub}</span>}
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="sr-only">{t.openPrefix} </span>
                            <span className="font-semibold tabular-nums">{x.number}</span>
                            <Badge status={x.status} t={t} />
                          </span>
                          <span className="text-sm text-ink-muted [overflow-wrap:anywhere]">{[say(x.service.name, locale), x.people > 1 ? format(t.peopleN, { n: x.people }) : "", x.name].filter(Boolean).join(" · ")}</span>
                        </span>
                        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-ink-muted rtl:rotate-180" />
                      </button>
                      {x.status === "requested" && (
                        <span className="flex gap-2">
                          <button type="button" onClick={() => void quickConfirm(x.number)} aria-disabled={busy !== null || undefined} className={`${button} bg-ink text-white hover:bg-ink-hover aria-disabled:opacity-60`}>
                            <Check aria-hidden="true" className="size-4" />
                            {t.actions.confirm}
                            <span className="sr-only"> {x.number}</span>
                          </button>
                          {call && (
                            <a href={call.tel} className={`${button} border border-line font-medium text-ink hover:bg-sunken`}>
                              <Phone aria-hidden="true" className="size-4" />
                              {t.call}
                              <span className="sr-only"> {x.number}</span>
                            </a>
                          )}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      <Modal open={Boolean(b)} onClose={() => setOpen(null)} title={b ? format(t.detailTitle, { number: b.number }) : ""} closeLabel={t.close} labelId="dash-booking-title" wide>
        {b && open && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge status={b.status} t={t} />
              {b.status === "cancelled" && b.cancelledBy && <span className="text-sm text-ink-muted">{t.cancelledBy[b.cancelledBy]}</span>}
            </div>
            <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[max-content_1fr]">
              <Row label={t.when} value={when(b, locale)} strong />
              <Row label={t.service} value={[say(b.service.name, locale), b.service.price ? itemPrice(b.service.price, locale) : ""].filter(Boolean).join(" · ")} />
              <Row label={t.people} value={b.people === 1 ? t.person1 : format(t.peopleN, { n: b.people })} />
              {b.name && <Row label={t.name} value={b.name} />}
              {b.phone && <Row label={t.phone} value={b.phone} />}
              {b.note && <Row label={t.note} value={b.note} />}
            </dl>
            {b.anonymised && <p className="text-sm text-ink-muted">{t.anonymised}</p>}
            {b.phone && (b.status === "requested" || b.status === "confirmed") && (
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <button type="button" onClick={() => setAskPhone("cancel_phone")} className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4">{t.cancelPhone}</button>
                <button type="button" onClick={() => setAskPhone("block")} className="inline-flex min-h-11 items-center text-sm font-medium text-danger underline underline-offset-4">{t.blockPhone}</button>
              </div>
            )}
            <div ref={actionsRef} className="flex flex-wrap gap-2">
              {b.actions.filter((a) => a !== "cancel").map((a, i) => (
                <button key={a} type="button" onClick={() => void act(a)} aria-disabled={busy !== null || undefined} className={`${button} aria-disabled:opacity-60 ${i === 0 ? "bg-ink text-white hover:bg-ink-hover" : "border border-line bg-white text-ink hover:bg-sunken"}`}>
                  {a === "confirm" && <Check aria-hidden="true" className="size-4" />}
                  {t.actions[a]}
                </button>
              ))}
              {b.phone && phoneLinks(b.phone) && (
                <a href={phoneLinks(b.phone)!.tel} className={`${button} border border-line bg-white font-medium text-ink hover:bg-sunken`}>
                  <Phone aria-hidden="true" className="size-4" />
                  {t.call}
                </a>
              )}
              {b.actions.includes("cancel") && (
                <button type="button" onClick={() => setAsking(true)} className={`${button} font-medium text-danger underline underline-offset-4 sm:ms-auto`}>
                  {t.actions.cancel}
                </button>
              )}
            </div>
            <p ref={noteRef} tabIndex={-1} role={note?.alert ? "alert" : "status"} className={`focus:outline-none ${note?.alert ? "text-danger" : "text-ink-muted"}`}>{note?.text}</p>
            <details>
              <summary className="inline-flex min-h-11 min-w-11 cursor-pointer items-center text-sm font-medium underline underline-offset-4">{t.history}</summary>
              <ol className="flex flex-col gap-1 pt-2 text-sm">
                {open.events.map((e, i) => (
                  <li key={i} className="flex flex-wrap gap-x-2">
                    <time dateTime={e.at} className="tabular-nums text-ink-muted">{stamp.format(new Date(e.at))}</time>
                    <span>{t.actors[e.actor]}: {t.kinds[e.kind]}</span>
                  </li>
                ))}
              </ol>
            </details>
          </div>
        )}
      </Modal>
      <Confirm
        open={askPhone !== null && Boolean(b)}
        onClose={() => setAskPhone(null)}
        onConfirm={() => void phoneAction()}
        title={askPhone === "block" ? t.blockTitle : t.cancelPhoneTitle}
        body={askPhone === "block" ? t.blockBody : t.cancelPhoneBody}
        confirmLabel={askPhone === "block" ? t.blockConfirm : t.cancelConfirm}
        cancelLabel={t.keep}
        closeLabel={t.close}
        danger
        busy={busy !== null}
        labelId="dash-booking-phone-title"
      />
      <Confirm
        open={asking && Boolean(b)}
        onClose={() => setAsking(false)}
        onConfirm={() => void act("cancel")}
        title={b ? format(t.cancelTitle, { number: b.number }) : ""}
        body={t.cancelBody}
        confirmLabel={t.cancelConfirm}
        cancelLabel={t.keep}
        closeLabel={t.close}
        danger
        busy={busy !== null}
        labelId="dash-booking-cancel-title"
      />
    </section>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="contents">
      <dt className="text-sm font-medium text-ink-muted sm:text-base">{label}</dt>
      <dd className={`min-w-0 [overflow-wrap:anywhere] ${strong ? "font-semibold" : ""}`}>{value}</dd>
    </div>
  );
}

function Badge({ status, t }: { status: OwnerBookingJson["status"]; t: T }) {
  const style =
    status === "requested" ? "bg-coral-soft text-ink"
    : status === "cancelled" || status === "expired" ? "border border-line text-ink-muted line-through"
    : status === "done" || status === "no_show" ? "border border-line text-ink-muted"
    : "border border-ink text-ink";
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-sm font-semibold ${style}`}>{t.status[status]}</span>;
}
