"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, CheckCircle2, Clock, Globe, X, Loader2, Rocket } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import { publishErrorText, publishWhereOf, type PublishWhere } from "@/lib/publish/error-text";
import { PUBLISH_STAGES, type PublishStage } from "@/lib/publish/progress";
import { checkLost, IDLE_MS, readProgress, type PublishAnswer } from "./publish-progress";
import type { LiveShareText } from "./live-moment";

// Shown only inside the open Publish dialog.
const ShowcaseOptIn = dynamic(() => import("./showcase-opt-in").then((m) => m.ShowcaseOptIn));

// The moment after publishing (share, QR code): loaded when the dialog opens, not in the first download.
// The site is live whatever the network does next: if this part fails to load, the address still shows.
const LiveMoment = dynamic(
  () =>
    import("./live-moment")
      .then((m) => m.LiveMoment)
      .catch(() => PlainAddress),
  { loading: () => <div aria-hidden="true" className="h-72 animate-pulse rounded-2xl bg-line" /> },
);

function PlainAddress({ url }: { url: string }) {
  return <p className="break-words rounded-lg bg-paper px-3 py-2 font-medium [overflow-wrap:anywhere]">{url}</p>;
}

// Shown only inside the open Publish dialog: not in the builder's first download.
const DomainSection = dynamic(() => import("./domain-section").then((m) => m.DomainSection));

type Info = { slug: string; url: string | null; status: "pending" | "published" | "taken_down" | null; publishedVersion: number | null; publishedAt?: string | null; prefix: string; suffix: string; demo?: boolean; demoSlug?: string | null };
type Phase = { kind: "idle" } | { kind: "publishing"; stage?: PublishStage } | { kind: "lost" } | { kind: "done"; url: string } | { kind: "error"; code: string; where?: PublishWhere };

interface Props {
  t: Messages["builder"];
  projectId: string;
  hasVersion: boolean;
  disabled: boolean;
  /** Tells the builder the live address (shown in the preview's address bar) and which version is live, or null. */
  onLive?: (url: string | null, version: number | null) => void;
  /** Changes were saved after the live version: the status says they aren't live yet. */
  behind?: boolean;
  /** Set to a function that opens the Publish dialog (for "Publish changes" in the chat). */
  openRef?: React.RefObject<(() => void) | null>;
  /** "How was it?" after a publish: the feedback page, with where it came from. */
  feedback?: { href: string; label: string };
  /** The Plan page, linked when the plan's live sites are all in use. */
  planHref?: string;
  /** "Show my site in the showcase, on the home page and in posts", offered once the site is live. */
  showcase?: { label: string; hint: string; saved: string; savedOff: string; failed: string; wording: string };
  /** Share and QR words for the moment after publishing, and the site's name for the message and poster. */
  share?: LiveShareText;
  siteName?: string;
  /** Places the status line and the Publish button in the top bar. */
  children: (parts: { status: React.ReactNode; button: React.ReactNode }) => React.ReactNode;
}

export function PublishBar({ t, projectId, hasVersion, disabled, onLive, behind = false, openRef, feedback, planHref, showcase, share, siteName = "", children }: Props) {
  const [info, setInfo] = useState<Info | null>(null);
  const [loading, setLoading] = useState(false);
  const [slug, setSlug] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const returnRef = useRef<HTMLElement | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);
  // Once the owner types an address, reloading the publish info must not replace it.
  const editedRef = useRef(false);

  const load = useCallback(async () => {
    const data: Info | null = await fetch(`/api/projects/${projectId}/publish`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (data) {
      setInfo(data);
      if (!editedRef.current) setSlug(data.slug);
    }
  }, [projectId]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/projects/${projectId}/publish`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: Info | null) => {
        if (!cancelled && data) {
          setInfo(data);
          if (!editedRef.current) setSlug(data.slug);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  // Keep keyboard and screen-reader users oriented after each outcome.
  useEffect(() => {
    if (phase.kind === "done") doneRef.current?.focus();
    if (phase.kind === "error") (phase.code.startsWith("slug") ? inputRef.current : alertRef.current)?.focus();
  }, [phase]);

  const open = () => {
    // Back to where the owner was when the dialog closes (the top bar's button, or the chat's).
    returnRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // A publish still running (the owner closed the dialog meanwhile) keeps its progress.
    setPhase((p) => (p.kind === "publishing" || p.kind === "lost" ? p : { kind: "idle" }));
    dialogRef.current?.showModal();
    // Refresh in the background: the suggested address follows the site name.
    setLoading(true);
    void load().finally(() => setLoading(false));
  };
  // Closing never stops a publish: it carries on and the live status updates when it ends.
  const close = () => {
    dialogRef.current?.close();
    const back = returnRef.current;
    (back?.isConnected ? back : openerRef.current)?.focus();
  };

  const publish = async () => {
    if (phase.kind === "publishing" || phase.kind === "lost" || disabled) return;
    setPhase({ kind: "publishing" });
    // Fetched while the site goes online (seconds), so the moment after is ready.
    void import("./live-moment").catch(() => undefined);
    // The last publish time as the server has it now: after a lost connection, a newer one means it went online.
    const before = await fetch(`/api/projects/${projectId}/publish`)
      .then((r) => (r.ok ? (r.json() as Promise<Info>) : null))
      .then((i) => (i ? (i.publishedAt ?? null) : (info?.publishedAt ?? null)))
      .catch(() => info?.publishedAt ?? null);
    // Nothing heard for this long (the server sends a line every 15 s): the connection is gone.
    const controller = new AbortController();
    const waiting = setTimeout(() => controller.abort(), IDLE_MS);
    let data: PublishAnswer;
    try {
      const res = await fetch(`/api/projects/${projectId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
        body: JSON.stringify({ slug }),
        signal: controller.signal,
      });
      clearTimeout(waiting);
      if (res.status === 429) return setPhase({ kind: "error", code: "too_many" });
      // Progress lines as the server reaches each stage, then the answer (plain JSON when refused early).
      data = res.headers.get("content-type")?.includes("ndjson") ? await readProgress(res, (stage) => setPhase({ kind: "publishing", stage })) : { status: res.status, ...(await res.json().catch(() => ({}))) };
    } catch {
      data = { status: 0, error: "lost" };
    } finally {
      clearTimeout(waiting);
    }
    const live = (url: string, s: unknown, publishedVersion: unknown) => {
      setInfo((i) => (i ? { ...i, url, slug: String(s), status: "published", publishedVersion: typeof publishedVersion === "number" ? publishedVersion : null } : i));
      setPhase({ kind: "done", url });
    };
    if (data.status === 0) {
      // The publish carries on on the server: look whether it went online before saying anything.
      setPhase({ kind: "lost" });
      const found = await checkLost(projectId, before);
      return found ? live(found.url, found.slug, found.publishedVersion) : setPhase({ kind: "error", code: "lost" });
    }
    if (data.status === 200 && typeof data.url === "string") return live(data.url, data.slug, data.publishedVersion);
    // A failure while going online is ours, not the owner's connection.
    const code = typeof data.error === "string" ? data.error : "failed";
    setPhase({ kind: "error", code: code === "failed" && data.lastStage === "going_live" ? "host_failed" : code, where: publishWhereOf(data.where) });
  };

  const published = info?.status === "published" && info.url ? info.url : null;
  // A site that was taken down keeps its address: the dialog must not fall back to the
  // first-time form (where the owner would be asked to choose an address again).
  const address = published ?? (info?.status === "taken_down" && info.url ? info.url : null);
  const errorText = phase.kind === "error" ? publishErrorText(t.publishErrors as Record<string, string>, phase.code, phase.where) : null;
  const slugError = phase.kind === "error" && phase.code.startsWith("slug");
  const working = phase.kind === "publishing" || phase.kind === "lost";
  const reviewPending = phase.kind === "error" && phase.code === "review_pending";
  const canOpen = hasVersion && !!info;
  const previewUrl = info ? `${info.prefix}${slug || "…"}${info.suffix}` : "";

  const liveVersion = published ? (info?.publishedVersion ?? null) : null;
  useEffect(() => {
    onLive?.(published, liveVersion);
  }, [onLive, published, liveVersion]);
  // The chat's "Publish changes" opens the same dialog, with the same checks.
  // Kept current after each render (open reads the latest state); null while it can't open.
  useEffect(() => {
    if (!openRef) return;
    openRef.current = canOpen ? open : null;
    return () => {
      openRef.current = null;
    };
  });

  // Said once to screen readers when a change in this visit puts the live site behind (not on arrival).
  const [said, setSaid] = useState("");
  const wasCurrent = useRef(false);
  useEffect(() => {
    if (published && !behind) wasCurrent.current = true;
    const text = published && behind && wasCurrent.current ? t.notLiveYet : "";
    const id = window.setTimeout(() => setSaid(text), 0);
    return () => window.clearTimeout(id);
  }, [published, behind, t.notLiveYet]);

  const status = published && behind ? (
    // Live, but newer changes are saved: still a link to the live site, saying so first (the Publish button is beside it).
    <a href={published} target="_blank" rel="noopener noreferrer" className="relative flex min-w-0 items-center gap-1.5 text-sm text-ink-muted after:absolute after:inset-x-0 after:-inset-y-3 hover:text-ink">
      <span aria-hidden="true" className="inline-flex size-2 shrink-0 rounded-full bg-warning" />
      <span className="truncate">
        <span className="font-medium text-ink sm:hidden">{t.notLiveShort}</span>
        <span className="font-medium text-ink max-sm:hidden">{t.notLiveYet}</span>
        <span className="sr-only">, {t.liveAt} </span>
        <span aria-hidden="true" className="max-sm:hidden"> · </span>
        <span className="underline underline-offset-4 max-sm:sr-only">{published.replace(/^https:\/\//, "")}</span>
      </span>
    </a>
  ) : published ? (
    <a href={published} target="_blank" rel="noopener noreferrer" className="relative flex min-w-0 items-center gap-1.5 text-sm text-ink-muted after:absolute after:inset-x-0 after:-inset-y-3 hover:text-ink">
      <span aria-hidden="true" className="relative flex size-2 shrink-0">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-lagoon opacity-60 motion-reduce:hidden" />
        <span className="relative inline-flex size-2 rounded-full bg-lagoon" />
      </span>
      <span className="truncate">
        <span className="max-sm:sr-only">{t.liveAt} </span><span className="font-medium text-ink underline underline-offset-4">{published.replace(/^https:\/\//, "")}</span>
      </span>
    </a>
  ) : (
    <p className="flex min-w-0 items-center gap-1.5 text-sm text-ink-muted">
      <Globe aria-hidden="true" className="size-3.5 shrink-0 max-sm:hidden" />
      <span className="truncate">{t.notPublished}</span>
    </p>
  );
  const button = (
    <button
      ref={openerRef}
      type="button"
      onClick={open}
      disabled={!canOpen}
      className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg bg-ink px-3 text-sm font-medium lg:min-h-9 text-white transition-colors hover:bg-ink-hover disabled:opacity-50 sm:px-4"
    >
      <Rocket aria-hidden="true" className="hidden size-4 sm:block" />
      {/* Already live: "Publish changes", so it isn't read as "not published yet" (same verb as the dialog). */}
      {published ? t.publishLive : t.publish}
    </button>
  );

  return (
    <>
      {children({ status, button })}
      <p role="status" className="sr-only">
        {said}
      </p>
      <dialog
        ref={dialogRef}
        aria-labelledby="publish-title"
        className={`m-auto max-h-[90dvh] w-[min(94vw,30rem)] overflow-y-auto rounded-2xl border border-line bg-white p-0 text-ink shadow-2xl backdrop:bg-scrim open:animate-[pop-in_0.2s_ease-out] ${phase.kind === "done" ? "max-sm:h-dvh max-sm:max-h-dvh max-sm:w-full max-sm:max-w-none max-sm:rounded-none max-sm:border-0" : ""}`}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
      >
        <div className="flex flex-col gap-4 p-5 max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6">
          {phase.kind === "done" ? (
            // The site just went live: full screen on phones, the address big, and the ways to share it.
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                {/* Close sits at the top here: full screen on phones, the bottom can be screens away. */}
                <div className="flex items-start gap-2">
                  <h2 id="publish-title" ref={doneRef} tabIndex={-1} className="flex flex-1 items-center gap-2 text-xl font-semibold focus:outline-none sm:text-2xl">
                    <CheckCircle2 aria-hidden="true" className="size-7 shrink-0 text-lagoon" /> {t.publishedTitle}
                  </h2>
                  <button type="button" onClick={close} aria-label={t.close} className="-me-2 -mt-2 inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-paper hover:text-ink">
                    <X aria-hidden="true" className="size-5" />
                  </button>
                </div>
                <p className="text-ink-muted">{t.publishedBody}</p>
              </div>
              {share ? (
                <LiveMoment t={t} share={share} url={phase.url} siteName={siteName} />
              ) : (
                <PlainAddress url={phase.url} />
              )}
              {showcase && <ShowcaseOptIn projectId={projectId} {...showcase} />}
              {feedback && (
                <a href={feedback.href} className="inline-flex min-h-11 w-fit items-center text-sm font-medium text-ink-muted underline underline-offset-4 hover:text-ink lg:min-h-9">
                  {feedback.label}
                </a>
              )}
            </div>
          ) : (
            <>
              <h2 id="publish-title" className="text-lg font-semibold">{t.publishTitle}</h2>
              {address ? (
                <p className="break-words rounded-lg bg-paper px-3 py-2 font-medium [overflow-wrap:anywhere]">{address}</p>
              ) : loading && !info ? (
                <div aria-hidden="true" className="h-24 animate-pulse rounded-lg bg-line" />
              ) : (
                <>
                  <p className="text-ink-muted">{t.publishBody}</p>
                  <div className="flex flex-col gap-2">
                    <label htmlFor="publish-slug" className="font-medium">{t.publishAddressLabel}</label>
                    <input
                      ref={inputRef}
                      id="publish-slug"
                      value={slug}
                      onChange={(e) => {
                        editedRef.current = true;
                        setSlug(e.target.value.toLowerCase());
                      }}
                      maxLength={40}
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-invalid={slugError || undefined}
                      aria-describedby={slugError ? "publish-error publish-slug-preview" : "publish-slug-hint publish-slug-preview"}
                      className="min-h-11 w-full rounded-lg border border-input bg-white px-3 text-base"
                    />
                    <p id="publish-slug-hint" className="text-ink-muted">{t.publishAddressHint}</p>
                    <p id="publish-slug-preview" aria-live="polite" className="break-words rounded-lg bg-paper px-3 py-2 font-medium [overflow-wrap:anywhere]">
                      {previewUrl}
                    </p>
                  </div>
                  {info?.demoSlug && (
                    <label className="flex items-start gap-3 rounded-lg border border-line p-3">
                      <input
                        type="checkbox"
                        // The address decides (one ending in -demo is a demo): the box follows it both ways.
                        checked={slug.endsWith("-demo")}
                        onChange={(e) => {
                          editedRef.current = true;
                          const base = slug.replace(/-demo$/, "");
                          setSlug(e.target.checked ? (base && base !== info.slug ? `${base}-demo` : info.demoSlug!) : base || info.slug);
                        }}
                        aria-describedby="publish-demo-hint"
                        className="mt-1 size-5 shrink-0 accent-ink"
                      />
                      <span className="flex flex-col gap-0.5">
                        <span className="font-medium">{t.publishAsDemo}</span>
                        <span id="publish-demo-hint" className="text-ink-muted">{t.publishAsDemoHint}</span>
                      </span>
                    </label>
                  )}
                  {info?.demo && <p className="rounded-lg bg-paper px-3 py-2 text-ink-muted">{t.publishDemoNote}</p>}
                </>
              )}
              {reviewPending ? (
                // Waiting for Gojoline's check is not a mistake: a calm note, and nothing to press again yet.
                <p id="publish-error" ref={alertRef} tabIndex={-1} role="status" className="flex gap-2 rounded-lg bg-sunken px-4 py-3 text-ink">
                  <Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> <span>{errorText}</span>
                </p>
              ) : errorText && (
                <p id="publish-error" ref={alertRef} tabIndex={-1} role="alert" className="rounded-lg bg-coral-soft px-4 py-3 text-destructive">
                  {errorText}
                  {phase.kind === "error" && phase.code === "plan_limit" && planHref && (
                    <>
                      {" "}
                      <a href={planHref} className="font-semibold text-ink underline underline-offset-4">{t.publishErrors.planLimitLink}</a>
                    </>
                  )}
                </p>
              )}
              {phase.kind === "publishing" && <PublishProgress t={t} stage={phase.stage} />}
              {phase.kind === "lost" && (
                <p role="status" className="flex items-center gap-2 text-ink">
                  <Loader2 aria-hidden="true" className="size-4 shrink-0 animate-spin motion-reduce:animate-none" /> {t.publishLost}
                </p>
              )}
              {!reviewPending && (
                <button
                  type="button"
                  onClick={publish}
                  aria-disabled={working || disabled}
                  className="min-h-11 rounded-lg bg-ink px-5 font-medium text-white hover:bg-ink-hover aria-disabled:opacity-50 text-sm lg:min-h-9"
                >
                  {address ? t.publishUpdate : t.publishNow}
                </button>
              )}
            </>
          )}
          {(phase.kind === "done" || published) && !working && <DomainSection t={t} projectId={projectId} />}
          {phase.kind !== "done" && <button
            type="button"
            onClick={close}
            className="min-h-11 self-end rounded-lg px-4 font-medium text-ink-muted hover:bg-paper text-sm lg:min-h-9"
          >
            {t.close}
          </button>}
        </div>
      </dialog>
    </>
  );
}

/**
 * The stages the server reported (its own events, not a timer) as a checklist: done ones ticked,
 * the current one spinning, later ones dashed. Screen readers hear one line per stage change.
 */
function PublishProgress({ t, stage }: { t: Messages["builder"]; stage?: PublishStage }) {
  const current = stage ? PUBLISH_STAGES.indexOf(stage) : 0;
  const step = (n: number) => t.publishStep.replace("{n}", String(n)).replace("{total}", String(PUBLISH_STAGES.length));
  // "Preparing" takes a moment only: the first thing announced is the general line.
  const spoken = !stage || stage === "preparing" ? t.publishing : `${step(current + 1)}: ${t.publishStages[stage]}`;
  return (
    <div className="flex flex-col gap-2 text-ink">
      <p role="status" className="sr-only">{spoken}</p>
      <p aria-hidden="true" className="text-sm text-ink-muted">{t.publishing}</p>
      <ol aria-hidden="true" className="flex flex-col gap-1.5 text-sm">
        {PUBLISH_STAGES.map((s, i) => (
          <li key={s} className="flex items-center gap-2">
            <span className={`flex size-5 shrink-0 items-center justify-center rounded-full ${i < current ? "bg-lagoon text-white" : i === current ? "border border-ink" : "border border-dashed border-faint"}`}>
              {i < current ? <Check className="size-3" strokeWidth={3} /> : i === current ? <Loader2 className="size-3 animate-spin motion-reduce:animate-none" /> : null}
            </span>
            <span className={i === current ? "font-medium text-ink" : "text-ink-muted"}>{t.publishStages[s]}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
