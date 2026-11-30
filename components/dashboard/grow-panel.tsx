"use client";

import { useId, useRef, useState } from "react";
import Link from "next/link";
import { AtSign, Check, ChevronDown, Copy, Download, ExternalLink, Loader2, MapPin, MessageCircle, QrCode, Search, Send, Users } from "lucide-react";
import type { Grow } from "@/lib/dashboard/overview";
import { GROW_STEPS, googleCheck, readyMessage, visitorGoal, type GrowStep } from "@/lib/dashboard/grow";
import { shareLinks } from "@/lib/dashboard/share";
import type { Messages } from "@/lib/i18n";
import { format } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/config";
import { LiveActions } from "./live-actions";
import type { PictureInput } from "./grow-pictures";

type T = Messages["dashboard"];
type W = T["grow"];
const card = "rounded-2xl border border-line bg-white";
/** On phones the buttons of a step stack at full width; from `sm` they sit in a row. */
const row = "grid gap-2 sm:flex sm:flex-wrap";
const button = "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-line bg-white px-3.5 text-sm font-medium text-ink transition-colors hover:border-faint hover:bg-sunken sm:w-auto lg:min-h-10";
const primary = "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-ink px-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink-hover sm:w-auto lg:min-h-10";
const ICONS = { google: MapPin, telegram: Send, whatsapp: MessageCircle, customers: Users, social: AtSign, qr: QrCode } satisfies Record<GrowStep, unknown>;
/** Which visit source shows a step working. */
const SOURCE: Partial<Record<GrowStep, keyof Grow["sources"]>> = { google: "google", telegram: "telegram", social: "facebook", qr: "qr" };

/** "Get customers": a visitor goal and six steps, the next one open, done ones folded away. */
export function GrowPanel({ g, t, locale, projectId, scan }: { g: Grow; t: T; locale: Locale; projectId: string; scan: string[] }) {
  const w = t.grow;
  const [done, setDone] = useState(new Set(g.done));
  const [saving, setSaving] = useState<GrowStep | null>(null);
  const [failed, setFailed] = useState<GrowStep | null>(null);
  const [lang, setLang] = useState<"en" | "am">(locale);

  if (!g.address) {
    return (
      <section className={`${card} mx-auto flex w-full max-w-3xl flex-col items-start gap-3 p-5 sm:p-6`}>
        <h2 className="text-lg font-semibold">{w.draftTitle}</h2>
        <p className="text-ink-muted">{w.draftBody}</p>
        <Link href={`/${locale}/build/${projectId}`} className={primary.replace("w-full ", "")}>
          {w.draftCta}
        </Link>
      </section>
    );
  }
  const { href, text } = g.address;
  const name = g.name || text;
  const message = readyMessage(lang, name, href, g.ordering);
  const links = shareLinks(href, readyMessage(locale, name, "", g.ordering).trim());
  const { goal, share } = visitorGoal(g.visitors);
  const next = GROW_STEPS.find((s) => !done.has(s));
  const picture = (extra: Partial<PictureInput> = {}): PictureInput => ({ name, tagline: g.tagline, href, text, colours: g.colours, scan: scan[0] ?? w.pictureScan, ...extra });

  async function toggle(step: GrowStep) {
    if (saving) return;
    const before = done;
    const after = new Set(done);
    if (after.has(step)) after.delete(step);
    else after.add(step);
    setDone(after);
    setSaving(step);
    setFailed(null);
    const res = await fetch(`/api/projects/${projectId}/growth`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ done: [...after] }) }).catch(() => null);
    setSaving(null);
    // Not saved: show it as it was and say so, so the list never claims more than is stored.
    if (!res?.ok) {
      setDone(before);
      setFailed(step);
    }
  }

  const body: Record<GrowStep, React.ReactNode> = {
    google: (
      <>
        <ol className="flex list-decimal flex-col gap-1.5 ps-5 text-ink-muted marker:font-semibold marker:text-ink">
          {w.steps.google.how.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <div className={row}>
          <External href="https://business.google.com/create" className={primary} label={w.steps.google.open} newTab={t.newTab} icon={<ExternalLink aria-hidden="true" className="size-4" />} />
          <CopyButton text={href} label={w.copyLink} w={w} />
          <External href={googleCheck(href)} className={button} label={w.steps.google.check} newTab={t.newTab} icon={<Search aria-hidden="true" className="size-4" />} />
        </div>
      </>
    ),
    telegram: (
      <div className={row}>
        <External href={links.telegram} className={primary} label={w.steps.telegram.share} newTab={t.newTab} icon={<Send aria-hidden="true" className="size-4" />} />
        <CopyButton text={message} label={w.copyMessage} w={w} />
      </div>
    ),
    whatsapp: (
      <div className={row}>
        <PictureButton kind="story" label={w.downloadStory} w={w} input={picture({ badge: g.ordering ? w.pictureOrder : undefined })} primaryStyle />
        <External href={links.whatsapp} className={button} label={w.steps.whatsapp.share} newTab={t.newTab} icon={<MessageCircle aria-hidden="true" className="size-4" />} />
      </div>
    ),
    customers: (
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p id="grow-message-label" className="text-sm font-medium">
            {w.messageLabel}
          </p>
          <div role="group" aria-label={w.messageLanguage} className="inline-flex rounded-lg border border-line p-0.5">
            {(["en", "am"] as const).map((l) => (
              <button key={l} type="button" lang={l} aria-pressed={lang === l} onClick={() => setLang(l)} className="min-h-9 rounded-md px-3 text-sm font-medium text-ink-muted aria-pressed:bg-ink aria-pressed:text-white">
                {l === "en" ? "English" : "አማርኛ"}
              </button>
            ))}
          </div>
        </div>
        {/* Read-only, so a paragraph: it grows to show all of it, the link included. */}
        <p id="grow-message" lang={lang} aria-labelledby="grow-message-label" className="whitespace-pre-wrap break-words rounded-lg border border-line bg-sunken px-3 py-2 select-all">
          {message}
        </p>
        <div className={row}>
          <CopyButton text={message} label={w.copyMessage} w={w} primaryStyle describedBy="grow-message" />
        </div>
      </div>
    ),
    social: (
      <div className={row}>
        <CopyButton text={href} label={w.copyLink} w={w} primaryStyle />
        <PictureButton kind="square" label={w.downloadSquare} w={w} input={picture()} />
      </div>
    ),
    qr: <LiveActions t={t} href={href} text={text} siteName={name} scan={scan} only="qr" />,
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <section aria-labelledby="grow-title" className={`${card} flex flex-col gap-4 p-5 sm:p-6`}>
        <div className="flex flex-col gap-1">
          <h2 id="grow-title" className="text-xl font-semibold tracking-tight">
            {w.title}
          </h2>
          <p className="text-ink-muted">{w.intro}</p>
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="font-semibold tabular-nums">{format(w.goal, { n: g.visitors, goal })}</p>
            <p className="text-sm text-ink-muted">{w.goalHint}</p>
          </div>
          <div role="progressbar" aria-label={w.goalLabel} aria-valuemin={0} aria-valuemax={goal} aria-valuenow={g.visitors} aria-valuetext={format(w.goal, { n: g.visitors, goal })} className="h-2.5 overflow-hidden rounded-full border border-line bg-sunken">
            <div className="h-full rounded-full bg-lagoon transition-[width] duration-700" style={{ width: `${Math.max(share * 100, g.visitors ? 4 : 0)}%` }} />
          </div>
          {g.visitors === 0 && <p className="text-sm text-ink-muted">{w.goalNone}</p>}
        </div>
        <p className="text-sm font-medium" aria-live="polite">
          {format(w.stepsDone, { n: done.size, total: GROW_STEPS.length })}
        </p>
      </section>

      <ol className="flex flex-col gap-3">
        {GROW_STEPS.map((step, i) => (
          <Step
            key={step}
            step={step}
            n={i + 1}
            w={w}
            done={done.has(step)}
            isNext={step === next}
            saving={saving === step}
            failed={failed === step}
            came={SOURCE[step] ? (g.sources[SOURCE[step]!] ?? 0) : 0}
            onToggle={() => void toggle(step)}
          >
            {body[step]}
          </Step>
        ))}
      </ol>
    </div>
  );
}

/**
 * One step: a <details> card. The next step to do starts open; done steps fold to one line.
 * The done switch sits in the body, next to what it describes.
 */
function Step({ step, n, w, done, isNext, saving, failed, came, onToggle, children }: { step: GrowStep; n: number; w: W; done: boolean; isNext: boolean; saving: boolean; failed: boolean; came: number; onToggle: () => void; children: React.ReactNode }) {
  const Icon = ICONS[step];
  const s = w.steps[step];
  const headingId = useId();
  // Open only as the page loads: a step the owner just ticked stays where it is until they close it.
  const [openAtFirst] = useState(isNext);
  return (
    <li>
      <details open={openAtFirst || undefined} className={`${card} group overflow-hidden ${done ? "bg-sunken/40" : ""} ${isNext ? "ring-2 ring-ink/10" : ""}`}>
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 py-3 sm:px-6 [&::-webkit-details-marker]:hidden">
          <span aria-hidden="true" className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${done ? "bg-lagoon text-white" : "bg-sunken text-ink"}`}>
            {done ? <Check className="size-5" /> : <Icon className="size-5" />}
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span id={headingId} role="heading" aria-level={3} className={`font-semibold ${done ? "text-ink-muted" : ""}`}>
              <span className="sr-only">{n}. </span>
              {s.title}
            </span>
            {done ? <span className="text-sm text-lagoon">{w.done}</span> : isNext ? <span className="text-sm font-medium text-ink-muted">{w.nextUp}</span> : null}
          </span>
          <ChevronDown aria-hidden="true" className="size-5 shrink-0 text-ink-muted transition-transform group-open:rotate-180" />
        </summary>
        <div className="flex flex-col gap-4 border-t border-line px-5 pt-4 pb-5 sm:px-6">
          <p className="text-ink-muted">{s.why}</p>
          {came > 0 && <p className="text-sm font-medium text-lagoon">{format(w.fromSource, { n: came })}</p>}
          {children}
          <div className="flex flex-col items-end gap-1 border-t border-line pt-3">
            <button type="button" aria-pressed={done} aria-describedby={headingId} disabled={saving} onClick={onToggle} className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium disabled:opacity-60 lg:min-h-9 ${done ? "text-lagoon hover:bg-sunken" : "text-ink-muted hover:bg-sunken hover:text-ink"}`}>
              <span aria-hidden="true" className={`flex size-5 items-center justify-center rounded-full border ${done ? "border-lagoon bg-lagoon text-white" : "border-line"}`}>
                {saving ? <Loader2 className="size-3.5 animate-spin" /> : done && <Check className="size-3.5" />}
              </span>
              {w.markDone}
            </button>
            {failed && (
              <p role="alert" className="text-sm text-danger">
                {w.saveFailed}
              </p>
            )}
          </div>
        </div>
      </details>
    </li>
  );
}

function External({ href, className, label, newTab, icon }: { href: string; className: string; label: string; newTab: string; icon: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {icon}
      {label}
      <span className="sr-only">{newTab}</span>
    </a>
  );
}

/** Copies, says so, and when the in-app browser blocks copying says how to copy by hand. */
function CopyButton({ text, label, w, primaryStyle = false, describedBy }: { text: string; label: string; w: W; primaryStyle?: boolean; describedBy?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copy = () => {
    if (timer.current) clearTimeout(timer.current);
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setState("copied");
        timer.current = setTimeout(() => setState("idle"), 2000);
      })
      .catch(() => setState("failed"));
  };
  return (
    <span className="flex flex-col gap-1 sm:inline-flex">
      <button type="button" onClick={copy} aria-describedby={describedBy} className={primaryStyle ? primary : button}>
        {state === "copied" ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
        {state === "copied" ? w.copied : label}
      </button>
      <span role="status" className={state === "failed" ? "text-sm text-ink-muted" : "sr-only"}>
        {state === "copied" ? w.copied : state === "failed" ? w.copyFailed : ""}
      </span>
      {state === "failed" && !describedBy && <span className="select-all break-all rounded-md bg-sunken px-2 py-1 text-sm">{text}</span>}
    </span>
  );
}

function PictureButton({ kind, label, w, input, primaryStyle = false }: { kind: "story" | "square"; label: string; w: W; input: PictureInput; primaryStyle?: boolean }) {
  const [state, setState] = useState<"idle" | "making" | "failed">("idle");
  return (
    <span className="flex flex-col gap-1 sm:inline-flex">
      <button
        type="button"
        disabled={state === "making"}
        onClick={() => {
          setState("making");
          // The drawing code and the QR library load only when a picture is asked for.
          import("./grow-pictures")
            .then((m) => m.downloadPicture(kind, input))
            .then(() => setState("idle"))
            .catch(() => setState("failed"));
        }}
        className={`${primaryStyle ? primary : button} disabled:opacity-60`}
      >
        {state === "making" ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <Download aria-hidden="true" className="size-4" />}
        {state === "making" ? w.making : label}
      </button>
      {state === "failed" && (
        <span role="alert" className="text-sm text-danger">
          {w.pictureFailed}
        </span>
      )}
    </span>
  );
}
