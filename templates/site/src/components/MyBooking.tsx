import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { bookingFromLocation, cancelBooking, fetchBooking, type TrackedBooking } from "../lib/booking-api";
import { formatDay, formatDuration, formatTime, toMin } from "../lib/booking-time";
import { bookingWords, fill, type BookingWords } from "../lib/booking-text";
import { useSite } from "../lib/context";
import { formatPrice, localePath } from "../lib/i18n";
import type { Lang, Text } from "../lib/types";

/* The booking page's live part: loaded in its own chunk on that page only. */

/** What the page says about the booking now (also read out after a refresh). */
export function bookingNext(b: TrackedBooking, w: BookingWords): string {
  if (b.status === "cancelled") return b.cancelledBy === "customer" ? w.next.cancelledCustomer : w.next.cancelledOwner;
  return w.next[b.status];
}

export default function MyBooking() {
  const { site, lang, page, text } = useSite();
  const w = bookingWords(lang);
  const [which, setWhich] = useState(() => bookingFromLocation(window.location));
  const [state, setState] = useState<{ booking?: TrackedBooking; error?: "not_found" | "down"; at?: Date; loading: boolean }>({ loading: Boolean(which) });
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
    void load();
  }, [load]);

  async function cancel() {
    if (!which) return;
    const r = await cancelBooking(which.number, which.token);
    setAsking(false);
    if (r.ok) {
      setState({ booking: r.booking, at: new Date(), loading: false });
      setNote({ text: w.cancelled });
    } else {
      setNote({ text: r.kind === "late" ? w.tooLate : w.failed, alert: true });
      if (r.kind === "late") void load();
    }
    requestAnimationFrame(() => nextRef.current?.focus());
  }

  const clock = (d: Date) => new Intl.DateTimeFormat(lang === "am" ? "am-ET" : "en-GB", { timeStyle: "short" }).format(d);
  const b = state.booking;
  const phone = site.business.phone;
  const ways = (
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      <a className="arrow-link" href={localePath("/", lang, site)}>
        {w.home}
      </a>
      {phone && (
        <a className="arrow-link" href={`tel:${phone.replace(/[^\d+]/g, "")}`}>
          {w.callShop}: {phone}
        </a>
      )}
    </div>
  );

  if (!which)
    return (
      <>
        <h1 className="font-heading text-3xl font-bold">{text(page.title)}</h1>
        <p>{w.none}</p>
        {ways}
      </>
    );

  return (
    <>
      <h1 className="font-heading text-3xl font-bold tabular-nums">{fill(w.booking, { number: which.number })}</h1>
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
      {b && <Details booking={b} lang={lang} w={w} nextRef={nextRef} />}
      {b?.canCancel && (
        <div className="grid gap-2">
          {asking ? (
            <div role="group" aria-label={w.cancel} className="booking-next">
              <p className="font-semibold">{w.cancelAsk}</p>
              <div className="flex flex-wrap gap-3">
                <button type="button" className="btn btn-outline" onClick={() => void cancel()}>
                  {w.cancelYes}
                </button>
                <button type="button" className="btn btn-outline" onClick={() => {
                    setAsking(false);
                    requestAnimationFrame(() => cancelRef.current?.focus());
                  }}
                >
                  {w.keep}
                </button>
              </div>
            </div>
          ) : (
            <button ref={cancelRef} type="button" className="arrow-link justify-self-start" onClick={() => setAsking(true)}>
              {w.cancel}
            </button>
          )}
        </div>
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

function Details({ booking: b, lang, w, nextRef }: { booking: TrackedBooking; lang: Lang; w: BookingWords; nextRef: RefObject<HTMLParagraphElement | null> }) {
  const say = (t: Text) => t[lang] || t.en || t.am || "";
  const open = b.status === "requested" || b.status === "confirmed";
  return (
    <>
      <p className="booking-status" data-status={b.status}>
        {w.status[b.status]}
      </p>
      <div className="booking-next">
        <p ref={nextRef} tabIndex={-1} className="booking-next-text font-semibold focus:outline-none">
          {bookingNext(b, w)}
        </p>
      </div>
      <dl className="booking-facts" data-past={!open || undefined}>
        <dt>{w.when}</dt>
        <dd>
          {formatDay(b.date, lang)}, {formatTime(toMin(b.time), lang)}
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
