"use client";

import { useEffect, useRef, useState } from "react";
import { Check, EyeOff, Star } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { format } from "@/lib/i18n/format";
import type { OwnerReviewJson, OwnerReviewList } from "@/lib/reviews/owner";
import { postDates } from "@/templates/site/src/lib/posts";
import { MAX_REPLY } from "@/templates/site/src/lib/reviews";
import { Confirm } from "./dialog";
import { PublishNow } from "./publish-now";

type T = Messages["dashboard"]["reviews"];
type TP = Pick<Messages["dashboard"], "publishNow" | "publishing" | "publishedNow" | "publishFailed" | "publishPaused">;
type View = keyof T["views"];
type Action = OwnerReviewJson["actions"][number];

const VIEWS: View[] = ["all", "pending", "approved", "hidden"];
const chip = "inline-flex min-h-11 shrink-0 items-center rounded-full border px-3.5 text-sm font-medium transition-colors lg:min-h-9";
const button = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-semibold aria-disabled:opacity-60";

/**
 * Reviews customers wrote on the live site, waiting ones first: each with its stars, words, name
 * (and how the site shows it), the private contact, Approve / Hide / Delete (delete asks first) and
 * a short reply. What the owner approves or hides changes on the site at the next publish, offered
 * right here. Rendered only once the site has a review, with its first page from the server.
 */
export function ReviewsPanel({ t, tp, locale, projectId, initial, live }: { t: T; tp: TP; locale: Locale; projectId: string; initial: OwnerReviewList; live: boolean }) {
  const [view, setView] = useState<View>("all");
  const [list, setList] = useState(initial.reviews);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; alert?: boolean } | null>(null);
  // Approving or hiding changes the site at the next publish: offered once something changed.
  const [changed, setChanged] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const first = useRef(true);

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
      })
      .catch(() => !cancelled && setError(true))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [projectId, view, attempt]);

  async function send(number: string, body: { action: Action } | { reply: string }): Promise<{ ok: true; review: OwnerReviewJson } | { ok: false; error: string }> {
    const res = await fetch(`/api/projects/${projectId}/reviews/${encodeURIComponent(number)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const data = res ? ((await res.json().catch(() => ({}))) as { review?: OwnerReviewJson; error?: string }) : {};
    return res?.ok && data.review ? { ok: true, review: data.review } : { ok: false, error: data.error ?? "failed" };
  }

  function replace(review: OwnerReviewJson) {
    // A deleted review leaves the list; others stay where they are, with their new status.
    setList((l) => (review.status === "deleted" ? l.filter((x) => x.number !== review.number) : l.map((x) => (x.number === review.number ? review : x))));
  }

  async function act(number: string, action: Action) {
    if (busy) return;
    setBusy(number);
    setNote(null);
    const r = await send(number, { action });
    setBusy(null);
    setDeleting(null);
    if (r.ok) {
      replace(r.review);
      setNote({ text: format(t.saved[action], { number }) });
      if (action !== "delete") setChanged(true);
    } else setNote({ text: r.error === "content" ? t.content : r.error === "wrong_status" ? t.changed : t.failed, alert: true });
    if (!r.ok && r.error === "wrong_status") setAttempt((a) => a + 1);
  }

  async function saveReply(number: string, reply: string) {
    if (busy) return false;
    setBusy(number);
    setNote(null);
    const r = await send(number, { reply });
    setBusy(null);
    if (!r.ok) {
      setNote({ text: r.error === "content" ? t.replyContent : t.failed, alert: true });
      return false;
    }
    replace(r.review);
    setNote({ text: format(reply.trim() ? t.replySaved : t.replyRemoved, { number }) });
    if (r.review.status === "approved") setChanged(true);
    return true;
  }

  const dates = (d: string) => postDates(d, locale)[0];

  return (
    <section aria-labelledby="dash-reviews-title" aria-busy={loading || undefined} className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-4 sm:p-6">
      <h2 id="dash-reviews-title" className="text-base font-semibold">{t.title}</h2>
      <p className="text-ink-muted">{t.intro}</p>
      <div role="group" aria-label={t.viewLabel} className="chips-scroll -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
        {VIEWS.map((v) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`${chip} ${view === v ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:bg-sunken"}`}>
            {t.views[v]}
          </button>
        ))}
      </div>
      <div role={note?.alert ? "alert" : "status"} className={note ? "flex flex-col gap-3 rounded-xl border border-line p-3" : "sr-only"}>
        {note && <p className={note.alert ? "text-danger" : ""}>{note.text}</p>}
        {note && !note.alert && changed && (live ? <PublishNow t={tp} projectId={projectId} /> : <p className="text-sm text-ink-muted">{t.notLive}</p>)}
      </div>
      {error ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-line p-4">
          <p>{t.loadFailed}</p>
          <button type="button" onClick={() => setAttempt((a) => a + 1)} className={`${button} border border-line font-medium`}>{t.retry}</button>
        </div>
      ) : list.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line p-4 text-ink-muted">{t.emptyViews[view]}</p>
      ) : (
        <ul className={`flex flex-col divide-y divide-line transition-opacity ${loading ? "opacity-60" : ""}`}>
          {list.map((r) => (
            <li key={r.number} className={`flex flex-col gap-2 py-3 ${r.status === "pending" ? "border-s-4 border-s-coral ps-3" : ""}`} aria-labelledby={`review-${r.number}-head`}>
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
              {r.contact && <p className="text-sm [overflow-wrap:anywhere]"><span className="text-ink-muted">{t.contact}: </span>{r.contact}</p>}
              {r.reply && (
                <div className="border-s-2 border-line ps-3 text-sm">
                  <p className="font-semibold">{t.yourReply}</p>
                  <p className="whitespace-pre-line text-ink-muted [overflow-wrap:anywhere]">{r.reply}</p>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {r.actions.includes("approve") && (
                  <button type="button" onClick={() => void act(r.number, "approve")} aria-disabled={busy !== null || undefined} aria-label={format(t.actionFor, { action: t.actions.approve, number: r.number })} className={`${button} bg-ink text-white hover:bg-ink-hover`}>
                    <Check aria-hidden="true" className="size-4" />
                    {t.actions.approve}
                  </button>
                )}
                {r.actions.includes("hide") && (
                  <button type="button" onClick={() => void act(r.number, "hide")} aria-disabled={busy !== null || undefined} aria-label={format(t.actionFor, { action: t.actions.hide, number: r.number })} className={`${button} border border-line bg-white font-medium text-ink hover:bg-sunken`}>
                    <EyeOff aria-hidden="true" className="size-4" />
                    {t.actions.hide}
                  </button>
                )}
                <ReplyEditor t={t} review={r} busy={busy !== null} onSave={(reply) => saveReply(r.number, reply)} />
                {r.actions.includes("delete") && (
                  <button type="button" onClick={() => setDeleting(r.number)} aria-label={format(t.actionFor, { action: t.actions.delete, number: r.number })} className={`${button} font-medium text-danger underline underline-offset-4 sm:ms-auto`}>
                    {t.actions.delete}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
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

/** The owner's short public reply under a review: opens in place, saves through the content checks. */
function ReplyEditor({ t, review, busy, onSave }: { t: T; review: OwnerReviewJson; busy: boolean; onSave: (reply: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(review.reply ?? "");
  const id = `review-${review.number}-reply`;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} aria-expanded={false} aria-controls={id} className={`${button} border border-line bg-white font-medium text-ink hover:bg-sunken`}>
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
          <button type="button" aria-disabled={busy || undefined} onClick={() => void onSave("").then((ok) => ok && (setValue(""), setOpen(false)))} className={`${button} border border-line bg-white font-medium text-ink hover:bg-sunken`}>{t.replyRemove}</button>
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
