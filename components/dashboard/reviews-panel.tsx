"use client";

import { useEffect, useRef, useState } from "react";
import { Check, EyeOff, Loader2, Mail, Phone, Star } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { format } from "@/lib/i18n/format";
import { phoneLinks } from "@/lib/dashboard/phone";
import type { OwnerReviewJson, OwnerReviewList } from "@/lib/reviews/owner";
import type { TakeOffState } from "@/lib/reviews/republish";
import { postDates } from "@/templates/site/src/lib/posts";
import { MAX_REPLY } from "@/templates/site/src/lib/reviews";
import { Confirm } from "./dialog";
import { PublishNow } from "./publish-now";

type T = Messages["dashboard"]["reviews"];
type TP = Pick<Messages["dashboard"], "publishNow" | "publishing" | "publishedNow" | "publishFailed" | "publishPaused">;
type View = keyof T["views"];
type Action = OwnerReviewJson["actions"][number];
/** What happened to one review, shown inside its own item (on screen where the owner acted). */
type Note = { number: string; text: string; alert?: boolean; progress?: boolean; publish?: boolean };

const VIEWS: View[] = ["all", "pending", "approved", "hidden"];
const chip = "inline-flex min-h-11 shrink-0 items-center rounded-full border px-3.5 text-sm font-medium transition-colors lg:min-h-9";
const button = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-semibold aria-disabled:opacity-60";
const outline = `${button} border border-line bg-white font-medium text-ink hover:bg-sunken`;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Watching a take-off: how often, and how long before saying it isn't done yet. */
const POLL_MS = 4000;
const WATCH_MS = 4 * 60_000;

/**
 * Reviews customers wrote on the live site, waiting ones first: each with its stars, words, name
 * (and how the site shows it), the private contact (call or email in one tap), Approve / Hide /
 * Delete (delete asks first) and a short reply. What happened shows inside the review itself, with
 * Publish now after an approval; hiding or deleting a review that is on the live site takes it off
 * at once (the server publishes the live version again) and says how that went. Rendered only
 * once the site has a review, with its first page from the server.
 */
export function ReviewsPanel({ t, tp, errors, locale, projectId, initial, live }: { t: T; tp: TP; errors?: Record<string, string>; locale: Locale; projectId: string; initial: OwnerReviewList; live: boolean }) {
  const [view, setView] = useState<View>("all");
  // The view the list on screen belongs to (kept while another one loads).
  const [shownView, setShownView] = useState<View>("all");
  const [list, setList] = useState(initial.reviews);
  const [more, setMore] = useState(initial.more);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const first = useRef(true);
  const listRef = useRef<HTMLUListElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetch(`/api/projects/${projectId}/reviews?view=${view}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("load"))))
      .then((d: OwnerReviewList) => {
        if (cancelled) return;
        setError(false);
        setList(d.reviews);
        setMore(d.more);
        setShownView(view);
        setNote(null);
      })
      .catch(() => !cancelled && setError(true))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [projectId, view, attempt]);

  /** The next page of this view, below the ones shown; focus goes to the first new review. */
  async function showMore() {
    if (loadingMore) return;
    setLoadingMore(true);
    const shown = list.filter((r) => r.status !== "deleted").length;
    const d = await fetch(`/api/projects/${projectId}/reviews?view=${shownView}&offset=${shown}`)
      .then((r) => (r.ok ? (r.json() as Promise<OwnerReviewList>) : null))
      .catch(() => null);
    setLoadingMore(false);
    if (!d) return setNote({ number: "", text: t.loadFailed, alert: true });
    const known = new Set(list.map((r) => r.number));
    const added = d.reviews.filter((r) => !known.has(r.number));
    setList((l) => [...l, ...added]);
    setMore(d.more);
    if (added[0]) setTimeout(() => listRef.current?.querySelector<HTMLElement>(`li[data-number="${added[0]!.number}"] [data-actions] button`)?.focus(), 60);
  }

  /** Focus after an action: the review's first button left, else its note; after a delete the next review, else the heading. */
  function focusAfter(number: string, deleted: boolean) {
    setTimeout(() => {
      const items = [...(listRef.current?.querySelectorAll<HTMLElement>(":scope > li[data-number]") ?? [])];
      const at = items.findIndex((li) => li.dataset.number === number);
      if (!deleted) {
        const item = items[at];
        return (item?.querySelector<HTMLElement>("[data-actions] button:not([aria-disabled])") ?? item?.querySelector<HTMLElement>("[data-note]"))?.focus();
      }
      const next = items.slice(at + 1).find((li) => li.dataset.status !== "deleted") ?? items.slice(0, Math.max(at, 0)).reverse().find((li) => li.dataset.status !== "deleted");
      (next?.querySelector<HTMLElement>("[data-actions] button") ?? headingRef.current)?.focus();
    }, 60);
  }

  type Sent = { ok: true; review: OwnerReviewJson; site?: TakeOffState; since?: string | null; where?: { page: string; section: string } } | { ok: false; error: string };
  async function send(number: string, body: { action: Action } | { reply: string }): Promise<Sent> {
    const res = await fetch(`/api/projects/${projectId}/reviews/${encodeURIComponent(number)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const data = res ? ((await res.json().catch(() => ({}))) as { review?: OwnerReviewJson; error?: string; site?: TakeOffState; since?: string | null; where?: { page: string; section: string } }) : {};
    return res?.ok && data.review ? { ok: true, review: data.review, site: data.site, since: data.since, where: data.where } : { ok: false, error: data.error ?? "failed" };
  }

  /**
   * The live site is being published again without the review (in the background): watch its
   * publish time until it is newer than before, then say it's gone; after a few minutes, say it
   * isn't yet and offer Publish now.
   */
  async function watchTakeOff(number: string, since: string | null) {
    for (let i = 0; i < WATCH_MS / POLL_MS; i++) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      const info = await fetch(`/api/projects/${projectId}/publish`)
        .then((r) => (r.ok ? (r.json() as Promise<{ publishedAt?: string | null }>) : null))
        .catch(() => null);
      if (info?.publishedAt && (!since || info.publishedAt > since)) {
        setNote((n) => (n?.number === number ? { number, text: format(t.removed, { number }) } : n));
        return;
      }
    }
    setNote((n) => (n?.number === number ? { number, text: format(t.removeFailed, { number }), alert: true, publish: true } : n));
  }

  // A deleted review stays as a short line with its note until the list is loaded again.
  const replace = (review: OwnerReviewJson) => setList((l) => l.map((x) => (x.number === review.number ? review : x)));

  async function act(number: string, action: Action) {
    if (busy) return;
    setBusy(number);
    setNote(null);
    const r = await send(number, { action });
    setBusy(null);
    setDeleting(null);
    if (r.ok) {
      replace(r.review);
      // An approved review hidden or deleted leaves the live site: on its way now (watched), or why not.
      const off = action === "approve" ? undefined : r.site;
      if ((off === "removing" || off === "queued") && action !== "approve") {
        setNote({ number, text: format(t.removing[action], { number }), progress: true });
        void watchTakeOff(number, r.since ?? null);
      } else if (off === "limited" || off === "unverified" || off === "anchors") {
        setNote({ number, text: format(t.takeOffRefused[off], { number, page: r.where?.page ?? "/", section: r.where?.section ?? "" }), alert: true, publish: off !== "anchors" });
      } else setNote({ number, text: format(t.saved[action], { number }), publish: action === "approve" && live });
    } else {
      setNote({ number, text: r.error === "content" ? t.content : r.error === "wrong_status" ? t.changed : t.failed, alert: true });
      if (r.error === "wrong_status") setAttempt((a) => a + 1);
    }
    focusAfter(number, r.ok && r.review.status === "deleted");
  }

  async function saveReply(number: string, reply: string) {
    if (busy) return false;
    setBusy(number);
    setNote(null);
    const r = await send(number, { reply });
    setBusy(null);
    if (!r.ok) {
      setNote({ number, text: r.error === "content" ? t.replyContent : t.failed, alert: true });
      return false;
    }
    replace(r.review);
    setNote({ number, text: format(reply.trim() ? t.replySaved : t.replyRemoved, { number }), publish: r.review.status === "approved" && live });
    focusAfter(number, false);
    return true;
  }

  const dates = (d: string) => postDates(d, locale)[0];
  const visible = list.filter((r) => r.status !== "deleted" || note?.number === r.number);

  const noteView = (n: Note) => (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-paper p-3">
      <p data-note tabIndex={-1} className={`flex items-center gap-2 ${n.alert ? "font-semibold text-danger" : ""}`}>
        {n.progress && <Loader2 aria-hidden="true" className="size-4 shrink-0 animate-spin" />}
        {n.text}
      </p>
      {n.publish && (live ? <PublishNow t={tp} projectId={projectId} errors={errors} /> : <p className="text-sm text-ink-muted">{t.notLive}</p>)}
    </div>
  );

  return (
    <section aria-labelledby="dash-reviews-title" aria-busy={loading || undefined} className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-4 sm:p-6">
      <h2 id="dash-reviews-title" ref={headingRef} tabIndex={-1} className="text-base font-semibold focus:outline-none">{t.title}</h2>
      <p className="text-ink-muted">{t.intro}</p>
      <div role="group" aria-label={t.viewLabel} className="chips-scroll -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
        {VIEWS.map((v) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`${chip} ${view === v ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:bg-sunken"}`}>
            {t.views[v]}
          </button>
        ))}
      </div>
      {/* Fixed live regions (never re-rendered with another role): what happened is read out; it shows inside the review. */}
      <p aria-live="polite" className="sr-only">{note && !note.alert ? note.text : ""}</p>
      <p aria-live="assertive" className="sr-only">{note?.alert ? note.text : ""}</p>
      {error ? (
        <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-line p-4">
          <p className="font-semibold">{t.loadFailed}</p>
          <button type="button" onClick={() => setAttempt((a) => a + 1)} className={outline}>{t.retry}</button>
        </div>
      ) : visible.length === 0 ? (
        <p className={`rounded-xl border border-dashed border-line p-4 text-ink-muted ${loading ? "opacity-60" : ""}`}>{t.emptyViews[shownView]}</p>
      ) : (
        <ul ref={listRef} className={`flex flex-col divide-y divide-line transition-opacity ${loading ? "opacity-60" : ""}`}>
          {visible.map((r) =>
            r.status === "deleted" ? (
              <li key={r.number} data-number={r.number} data-status="deleted" className="py-3">
                {note?.number === r.number && noteView(note)}
              </li>
            ) : (
              <li key={r.number} data-number={r.number} data-status={r.status} className={`flex flex-col gap-2 py-3 ${r.status === "pending" ? "border-s-4 border-s-coral ps-3" : ""}`} aria-labelledby={`review-${r.number}-head`}>
                <div id={`review-${r.number}-head`} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold tabular-nums">{r.number}</span>
                  <Badge status={r.status} t={t} />
                  {r.rating ? (
                    <span role="img" aria-label={format(t.stars, { n: r.rating })} className="inline-flex text-ink">
                      {Array.from({ length: 5 }, (_, i) => (
                        <Star key={i} aria-hidden="true" className={`size-4 ${i < r.rating! ? "fill-current" : "opacity-30"}`} />
                      ))}
                    </span>
                  ) : (
                    <span className="text-sm text-ink-muted">{t.noRating}</span>
                  )}
                  <time dateTime={r.date} className="text-sm text-ink-muted">{dates(r.date)}</time>
                </div>
                <p lang={r.lang ?? undefined} className="whitespace-pre-line [overflow-wrap:anywhere]">{r.text}</p>
                <p className="text-sm">
                  <span className="font-semibold [overflow-wrap:anywhere]">{r.name}</span>
                  {r.shownName && r.shownName !== r.name && <span className="text-ink-muted"> · {format(t.shownAs, { name: r.shownName })}</span>}
                </p>
                {r.contact && <Contact t={t} contact={r.contact} />}
                {r.reply && (
                  <div className="border-s-2 border-line ps-3 text-sm">
                    <p className="font-semibold">{t.yourReply}</p>
                    <p className="whitespace-pre-line text-ink-muted [overflow-wrap:anywhere]">{r.reply}</p>
                  </div>
                )}
                <div data-actions className="flex flex-wrap items-center gap-2">
                  {r.actions.includes("approve") && (
                    <button type="button" onClick={() => void act(r.number, "approve")} aria-disabled={busy !== null || undefined} aria-label={format(t.actionFor, { action: t.actions.approve, number: r.number })} className={`${button} bg-ink text-white hover:bg-ink-hover`}>
                      <Check aria-hidden="true" className="size-4" />
                      {t.actions.approve}
                    </button>
                  )}
                  {r.actions.includes("hide") && (
                    <button type="button" onClick={() => void act(r.number, "hide")} aria-disabled={busy !== null || undefined} aria-label={format(t.actionFor, { action: t.actions.hide, number: r.number })} className={outline}>
                      <EyeOff aria-hidden="true" className="size-4" />
                      {t.actions.hide}
                    </button>
                  )}
                  <ReplyEditor t={t} review={r} busy={busy !== null} onSave={(reply) => saveReply(r.number, reply)} />
                  {r.actions.includes("delete") && (
                    <button type="button" onClick={() => setDeleting(r.number)} aria-disabled={busy !== null || undefined} aria-label={format(t.actionFor, { action: t.actions.delete, number: r.number })} className={`${button} font-medium text-danger underline underline-offset-4 sm:ms-auto`}>
                      {t.actions.delete}
                    </button>
                  )}
                </div>
                {note?.number === r.number && noteView(note)}
              </li>
            ),
          )}
        </ul>
      )}
      {!error && more && (
        <button type="button" onClick={() => void showMore()} aria-disabled={loadingMore || undefined} className={`${outline} self-start`}>
          {loadingMore && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
          {t.showMore}
        </button>
      )}
      {note?.number === "" && <p className="font-semibold text-danger">{note.text}</p>}
      <p className="text-sm text-ink-muted">{t.publishHint}</p>
      <Confirm
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && void act(deleting, "delete")}
        title={deleting ? format(t.deleteTitle, { number: deleting }) : ""}
        body={t.deleteBody}
        confirmLabel={t.deleteConfirm}
        cancelLabel={t.keep}
        closeLabel={t.close}
        danger
        busy={busy !== null}
        labelId="dash-review-delete-title"
      />
    </section>
  );
}

/** The private contact, with a one-tap call or email (as orders and bookings). */
function Contact({ t, contact }: { t: T; contact: string }) {
  const phone = phoneLinks(contact);
  const email = !phone && EMAIL.test(contact) ? `mailto:${contact}` : null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      <p className="[overflow-wrap:anywhere]">
        <span className="text-ink-muted">{t.contact}: </span>
        {contact}
      </p>
      {phone && (
        <a href={phone.tel} className={outline}>
          <Phone aria-hidden="true" className="size-4" />
          {t.call}
        </a>
      )}
      {email && (
        <a href={email} className={outline}>
          <Mail aria-hidden="true" className="size-4" />
          {t.email}
        </a>
      )}
    </div>
  );
}

/** The owner's short public reply under a review: opens in place, saves through the content checks. */
function ReplyEditor({ t, review, busy, onSave }: { t: T; review: OwnerReviewJson; busy: boolean; onSave: (reply: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(review.reply ?? "");
  const id = `review-${review.number}-reply`;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} aria-expanded={false} aria-controls={id} className={outline}>
        {t.reply}
        <span className="sr-only"> {review.number}</span>
      </button>
    );
  }
  return (
    <div id={id} className="flex w-full flex-col gap-2">
      <label htmlFor={`${id}-text`} className="text-sm font-medium">{format(t.replyLabel, { number: review.number })}</label>
      <textarea id={`${id}-text`} rows={3} maxLength={MAX_REPLY} value={value} onChange={(e) => setValue(e.currentTarget.value)} aria-describedby={`${id}-left`} autoFocus className="min-h-11 w-full rounded-lg border border-input bg-white px-3 py-2 text-base" />
      <p id={`${id}-left`} className="text-sm text-ink-muted">{format(t.replyLeft, { n: MAX_REPLY - value.length })}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-disabled={busy || undefined} onClick={() => void onSave(value).then((ok) => ok && setOpen(false))} className={`${button} bg-ink text-white hover:bg-ink-hover`}>{t.replySave}</button>
        {review.reply && (
          <button type="button" aria-disabled={busy || undefined} onClick={() => void onSave("").then((ok) => ok && (setValue(""), setOpen(false)))} className={outline}>{t.replyRemove}</button>
        )}
        <button type="button" onClick={() => setOpen(false)} className={`${button} font-medium text-ink underline underline-offset-4`}>{t.close}</button>
      </div>
    </div>
  );
}

function Badge({ status, t }: { status: OwnerReviewJson["status"]; t: T }) {
  const style = status === "pending" ? "bg-coral-soft text-ink" : status === "approved" ? "border border-ink text-ink" : "border border-line text-ink-muted";
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-sm font-semibold ${style}`}>{t.status[status]}</span>;
}
