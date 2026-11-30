"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Copy, AtSign, Download, ExternalLink, Loader2, MapPin, MessageCircle, QrCode, Search, Send, Users } from "lucide-react";
import type { Grow } from "@/lib/dashboard/overview";
import { GROW_STEPS, googleCheck, readyMessage, visitorGoal, type GrowStep } from "@/lib/dashboard/grow";
import { shareLinks } from "@/lib/dashboard/share";
import type { Messages } from "@/lib/i18n";
import { format } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/config";
import { LiveActions } from "./live-actions";

type T = Messages["dashboard"];
const card = "rounded-2xl border border-line bg-white";
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-white px-3.5 text-sm font-medium text-ink transition-colors hover:border-faint hover:bg-sunken lg:min-h-10";
const primary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-ink px-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink-hover lg:min-h-10";
const ICONS = { google: MapPin, telegram: Send, whatsapp: MessageCircle, customers: Users, social: AtSign, qr: QrCode } satisfies Record<GrowStep, unknown>;
/** Which visit source shows a step working. */
const SOURCE: Partial<Record<GrowStep, keyof Grow["sources"]>> = { google: "google", telegram: "telegram", social: "facebook", qr: "qr" };

/** "Get customers": a visitor goal and six steps that bring people to a live site. */
export function GrowPanel({ g, t, locale, projectId, scan }: { g: Grow; t: T; locale: Locale; projectId: string; scan: string[] }) {
  const w = t.grow;
  const [done, setDone] = useState(new Set(g.done));
  const [lang, setLang] = useState<"en" | "am">(locale);

  if (!g.address) {
    return (
      <section className={`${card} mx-auto flex w-full max-w-3xl flex-col items-start gap-3 p-5 sm:p-6`}>
        <h2 className="text-lg font-semibold">{w.draftTitle}</h2>
        <p className="text-ink-muted">{w.draftBody}</p>
        <Link href={`/${locale}/build/${projectId}`} className={primary}>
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

  async function toggle(step: GrowStep) {
    const next = !done.has(step);
    setDone((d) => {
      const s = new Set(d);
      if (next) s.add(step);
      else s.delete(step);
      return s;
    });
    const res = await fetch(`/api/projects/${projectId}/growth`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ step, done: next }) }).catch(() => null);
    // Not saved: show it as it was, so the list never claims more than is stored.
    if (!res?.ok)
      setDone((d) => {
        const s = new Set(d);
        if (next) s.delete(step);
        else s.add(step);
        return s;
      });
  }

  const actions: Record<GrowStep, React.ReactNode> = {
    google: (
      <>
        <ol className="flex list-decimal flex-col gap-1.5 ps-5 text-ink-muted marker:font-semibold marker:text-ink">
          {w.steps.google.how.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2">
          <a href="https://business.google.com/create" target="_blank" rel="noopener noreferrer" className={primary}>
            <ExternalLink aria-hidden="true" className="size-4" />
            {w.steps.google.open}
            <span className="sr-only">{t.newTab}</span>
          </a>
          <CopyButton text={href} label={w.copyLink} copied={w.copied} />
          <a href={googleCheck(href)} target="_blank" rel="noopener noreferrer" className={button}>
            <Search aria-hidden="true" className="size-4" />
            {w.steps.google.check}
            <span className="sr-only">{t.newTab}</span>
          </a>
        </div>
      </>
    ),
    telegram: (
      <div className="flex flex-wrap gap-2">
        <a href={links.telegram} target="_blank" rel="noopener noreferrer" className={primary}>
          <Send aria-hidden="true" className="size-4" />
          {w.steps.telegram.share}
          <span className="sr-only">{t.newTab}</span>
        </a>
        <CopyButton text={message} label={w.copyMessage} copied={w.copied} />
      </div>
    ),
    whatsapp: (
      <div className="flex flex-wrap gap-2">
        <PictureButton kind="story" label={w.downloadStory} w={w} input={{ name, tagline: g.tagline, href, text, colours: g.colours, scan: scan[0] ?? w.pictureScan, badge: g.ordering ? w.pictureOrder : undefined }} />
        <a href={links.whatsapp} target="_blank" rel="noopener noreferrer" className={button}>
          <MessageCircle aria-hidden="true" className="size-4" />
          {w.steps.whatsapp.share}
          <span className="sr-only">{t.newTab}</span>
        </a>
      </div>
    ),
    customers: (
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="grow-message" className="text-sm font-medium">
            {w.messageLabel}
          </label>
          <div role="group" aria-label={w.messageLanguage} className="inline-flex rounded-lg border border-line p-0.5">
            {(["en", "am"] as const).map((l) => (
              <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)} className="min-h-9 rounded-md px-3 text-sm font-medium text-ink-muted aria-pressed:bg-ink aria-pressed:text-white">
                {l === "en" ? "English" : "አማርኛ"}
              </button>
            ))}
          </div>
        </div>
        <textarea id="grow-message" readOnly lang={lang} value={message} rows={5} className="w-full resize-none rounded-lg border border-line bg-sunken px-3 py-2 text-base" />
        <div className="flex flex-wrap gap-2">
          <CopyButton text={message} label={w.copyMessage} copied={w.copied} primaryStyle />
        </div>
      </div>
    ),
    social: (
      <div className="flex flex-wrap gap-2">
        <CopyButton text={href} label={w.copyLink} copied={w.copied} primaryStyle />
        <PictureButton kind="square" label={w.downloadSquare} w={w} input={{ name, tagline: g.tagline, href, text, colours: g.colours, scan: scan[0] ?? w.pictureScan }} />
      </div>
    ),
    qr: <LiveActions t={t} href={href} text={text} siteName={name} scan={scan} only="qr" />,
  };

  const count = done.size;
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
          <div role="progressbar" aria-label={w.goalHint} aria-valuemin={0} aria-valuemax={goal} aria-valuenow={g.visitors} aria-valuetext={format(w.goal, { n: g.visitors, goal })} className="h-2.5 overflow-hidden rounded-full bg-sunken">
            <div className="h-full rounded-full bg-lagoon transition-[width] duration-700" style={{ width: `${Math.max(share * 100, g.visitors ? 4 : 0)}%` }} />
          </div>
          {g.visitors === 0 && <p className="text-sm text-ink-muted">{w.goalNone}</p>}
        </div>
        <p className="text-sm font-medium" aria-live="polite">
          {format(w.stepsDone, { n: count, total: GROW_STEPS.length })}
        </p>
      </section>

      <ol className="flex flex-col gap-3">
        {GROW_STEPS.map((step, i) => {
          const Icon = ICONS[step];
          const s = w.steps[step];
          const isDone = done.has(step);
          const src = SOURCE[step];
          const came = src ? (g.sources[src] ?? 0) : 0;
          return (
            <li key={step} className={`${card} flex flex-col gap-4 p-5 sm:p-6 ${isDone ? "bg-sunken/40" : ""}`}>
              <div className="flex items-start gap-3">
                <span aria-hidden="true" className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${isDone ? "bg-lagoon text-white" : "bg-sunken text-ink"}`}>
                  {isDone ? <Check className="size-5" /> : <Icon className="size-5" />}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <h3 className="font-semibold">
                    <span className="sr-only">{i + 1}. </span>
                    {s.title}
                  </h3>
                  <p className="text-ink-muted">{s.why}</p>
                  {came > 0 && <p className="text-sm font-medium text-lagoon">{format(w.fromSource, { n: came })}</p>}
                </div>
              </div>
              {actions[step]}
              <div className="flex justify-end border-t border-line pt-3">
                <button type="button" aria-pressed={isDone} onClick={() => void toggle(step)} className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium lg:min-h-9 ${isDone ? "text-lagoon hover:bg-sunken" : "text-ink-muted hover:bg-sunken hover:text-ink"}`}>
                  <span aria-hidden="true" className={`flex size-5 items-center justify-center rounded-full border ${isDone ? "border-lagoon bg-lagoon text-white" : "border-line"}`}>
                    {isDone && <Check className="size-3.5" />}
                  </span>
                  {isDone ? w.done : w.markDone}
                </button>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function CopyButton({ text, label, copied, primaryStyle = false }: { text: string; label: string; copied: string; primaryStyle?: boolean }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        void navigator.clipboard
          .writeText(text)
          .then(() => {
            setOk(true);
            setTimeout(() => setOk(false), 2000);
          })
          .catch(() => undefined)
      }
      className={primaryStyle ? primary : button}
    >
      {ok ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
      <span aria-live="polite">{ok ? copied : label}</span>
    </button>
  );
}

function PictureButton({ kind, label, w, input }: { kind: "story" | "square"; label: string; w: T["grow"]; input: import("./grow-pictures").PictureInput }) {
  const [state, setState] = useState<"idle" | "making" | "failed">("idle");
  return (
    <span className="inline-flex flex-col gap-1">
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
        className={`${button} disabled:opacity-60`}
      >
        {state === "making" ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <Download aria-hidden="true" className="size-4" />}
        {state === "making" ? w.making : label}
      </button>
      {state === "failed" && (
        <span role="alert" className="text-sm text-destructive">
          {w.pictureFailed}
        </span>
      )}
    </span>
  );
}
