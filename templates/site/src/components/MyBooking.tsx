import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { bookingFromLocation, cancelBooking, fetchBooking, type TrackedBooking } from "../lib/booking-api";
import { takeEarlyBooking } from "../lib/booking-early";
import { addisMomentText, bookingExpiryText, bookingNextText, earlyAnswer } from "../lib/status-paint";
import { formatDay, formatDuration, formatTime, timeLines, toMin } from "../lib/booking-time";
import { fill, pageWords, type PageWords } from "../lib/booking-page-text";
import { useSite } from "../lib/context";
import { formatPrice, localePath } from "../lib/i18n";
import type { Lang, Text } from "../lib/types";

/* The booking page's live part: loaded in its own chunk on that page only. */

/** What the page says about the booking now (also read out after a refresh; the early script says the same, lib/status-paint.ts). */
export function bookingNext(b: TrackedBooking, w: PageWords, business: string): string {
  return bookingNextText(b, w, business);
}

/** While a request waits for the business, the page looks again every minute it is on screen. */
const POLL_MS = 60_000;

/** The booking page's live part. Its heading is the page's (components/Booking.tsx keeps one h1): this says what it reads. */
export default function MyBooking({ onHeading }: { onHeading: (text: string | null) => void }) {
  const { site, lang, page, text } = useSite();
  const w = pageWords(lang);
  const business = text(site.name);
  const [which, setWhich] = useState(() => bookingFromLocation(window.location));
  // The page's early script may already have the answer (and shown it): start from it, no reload.
  const [state, setState] = useState<{ booking?: TrackedBooking; error?: "not_found" | "down"; at?: Date; loading: boolean }>(() => {
    const booking = which ? earlyAnswer<TrackedBooking>("__gojoBooking", which.number) : undefined;
    return booking ? { booking, at: new Date(), loading: false } : { loading: Boolean(which) };
  });
  const fromEarly = useRef(Boolean(state.booking));
  // The page's heading: the booking's number, or the page's title without a link.
  useEffect(() => onHeading(which ? fill(w.booking, { number: which.number }) : null), [which, w, onHeading]);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState<{ text: string; alert?: boolean } | null>(null);
  const nextRef = useRef<HTMLParagraphElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onHash = () => setWhich(bookingFromLocation(window.location));
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  const load = useCallback(async () => {
    if (!which) return;
    setState((s) => ({ ...s, loading: true }));
    const r = await fetchBooking(which.number, which.token);
    setState((s) => (r.ok ? { booking: r.booking, at: new Date(), loading: false } : { booking: s.booking, error: r.kind === "not_found" ? "not_found" : "down", at: s.at, loading: false }));
  }, [which]);

  useEffect(() => {
    if (fromEarly.current && which) {
      // Already answered: the request it came from is used up.
      fromEarly.current = false;
      void takeEarlyBooking(which.number);
      return;
    }
    void load();
  }, [load, which]);

  // Waiting to be confirmed: look again every minute while the page is visible.
  const waiting = state.booking?.status === "requested";
  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    return () => clearInterval(id);
  }, [waiting, load]);

  async function cancel() {
    if (!which) return;
    const r = await cancelBooking(which.number, which.token);
    setAsking(false);
    if (r.ok) {
      setState({ booking: r.booking, at: new Date(), loading: false });
      setNote({ text: w.cancelled });
    } else {
      setNote({ text: r.kind === "late" ? fill(w.tooLate, { business }) : w.failed, alert: true });
      if (r.kind === "late") void load();
    }
    requestAnimationFrame(() => nextRef.current?.focus());
  }

  const clock = (d: Date) => new Intl.DateTimeFormat(lang === "am" ? "am-ET" : "en-GB", { timeStyle: "short", timeZone: "Africa/Addis_Ababa" }).format(d);
  const b = state.booking;
  const phone = site.business.phone;
  const tel = phone ? `tel:${phone.replace(/[^\d+]/g, "")}` : null;
  const ways = (
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      <a className="arrow-link" href={localePath("/", lang, site)}>
        {w.home}
      </a>
      {tel && (
        <a className="arrow-link" href={tel}>
          {fill(w.callShop, { business })}: {phone}
        </a>
      )}
    </div>
  );

  if (!which)
    return (
      <>
        <p>{w.none}</p>
        {ways}
      </>
    );

  const open = b && (b.status === "requested" || b.status === "confirmed");
  return (
    <>
      {!b && state.loading && (
        <div role="status" className="booking-track-skeleton">
          <span className="sr-only">{w.loading}</span>
        </div>
      )}
      {state.error && !b && (
        <div role="alert" className="booking-next">
          <p>{state.error === "not_found" ? w.notFound : w.down}</p>
          {state.error === "not_found" && ways}
        </div>
      )}
      {b && <Details booking={b} lang={lang} w={w} business={business} nextRef={nextRef} />}
      {b?.canCancel && (
        <div className="grid gap-2">
          {asking ? (
            <div role="group" aria-label={w.cancel} className="booking-next">
              <p className="font-semibold">{w.cancelAsk}</p>
              <div className="flex flex-wrap gap-3">
                <button type="button" className="btn btn-outline" onClick={() => void cancel()}>
                  {w.cancelYes}
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => {
                    setAsking(false);
                    requestAnimationFrame(() => cancelRef.current?.focus());
                  }}
                >
                  {w.keep}
                </button>
              </div>
            </div>
          ) : (
            <>
              <button ref={cancelRef} type="button" className="arrow-link justify-self-start" onClick={() => setAsking(true)}>
                {w.cancel}
              </button>
              <p className="text-sm text-muted">{fill(w.cancelHint, { n: b.cancelHours })}</p>
            </>
          )}
        </div>
      )}
      {/* Past the cut-off: changes and cancels go through the business. */}
      {open && !b.canCancel && tel && (
        <a className="btn btn-outline justify-self-start" href={tel}>
          {fill(w.callToChange, { business })}
        </a>
      )}
      <p role={note?.alert ? "alert" : "status"} className={note?.alert ? "font-semibold" : "sr-only"}>
        {note?.text}
      </p>
      {(b || state.error === "down") && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" className="btn btn-outline" onClick={() => void load()} aria-disabled={state.loading || undefined}>
            {w.refresh}
          </button>
          <p role="status" className="text-sm text-muted">
            {state.loading ? w.loading : state.at && b ? fill(w.checked, { time: clock(state.at), status: w.status[b.status] }) : ""}
          </p>
        </div>
      )}
      {b && ways}
    </>
  );
}

function Details({ booking: b, lang, w, business, nextRef }: { booking: TrackedBooking; lang: Lang; w: PageWords; business: string; nextRef: RefObject<HTMLParagraphElement | null> }) {
  const say = (t: Text) => t[lang] || t.en || t.am || "";
  const open = b.status === "requested" || b.status === "confirmed";
  const t = timeLines(toMin(b.time), lang);
  return (
    <>
      <p className="booking-status" data-status={b.status}>
        {w.status[b.status]}
      </p>
      <div className="booking-next">
        <p ref={nextRef} tabIndex={-1} className="booking-next-text font-semibold focus:outline-none">
          {bookingNext(b, w, business)}
        </p>
        {bookingExpiryText(b, w, lang, addisMomentText) && <p>{bookingExpiryText(b, w, lang, addisMomentText)}</p>}
      </div>
      <dl className="booking-facts" data-past={!open || undefined}>
        <dt>{w.when}</dt>
        <dd aria-label={`${formatDay(b.date, lang)}, ${formatTime(toMin(b.time), lang)}`}>
          <span className="block">{formatDay(b.date, lang)}</span>
          <span className="block font-semibold">{t.main}</span>
          {t.sub && <span className="block text-sm font-normal">{t.sub}</span>}
        </dd>
        <dt>{w.what}</dt>
        <dd>
          {say(b.service.name)} · {formatDuration(b.service.durationMin, lang)}
          {b.service.price ? ` · ${formatPrice(b.service.price, lang)}` : ""}
        </dd>
        <dt>{w.forPeople}</dt>
        <dd>{b.people === 1 ? w.person1 : fill(w.peopleN, { n: b.people })}</dd>
      </dl>
    </>
  );
}
