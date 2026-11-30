"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { memo, useCallback, useEffect, useState } from "react";
import { ExternalLink, Globe, Lock, Monitor, RotateCw, Smartphone } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import type { Timeline } from "./build-timeline";
import type { PreviewView } from "./preview-view";
import { announcedStep } from "./timeline-label";

// Only the first visit to a site started from a template shows it.
// Shown while a first build runs (after the owner's first message): fetched when the page is
// idle, with the plain skeleton in its place if a very slow connection hasn't got it yet.
const loadPlaceholder = () => import("./build-placeholder").then((m) => m.BuildPlaceholder);
const BuildPlaceholder = dynamic(loadPlaceholder, { loading: () => <SiteSkeleton /> });
const TemplateSetup = dynamic(() => import("./template-setup").then((m) => m.TemplateSetup));

export type Device = "phone" | "desktop";

interface ControlsProps {
  t: Messages["builder"];
  url: string | null;
  /** The published address, when the site is live. */
  liveUrl: string | null;
  onReload: () => void;
  /** Only where there is room for a computer-sized preview. */
  device?: { value: Device; onChange: (d: Device) => void };
  className?: string;
}

const pill = "flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-paper px-3 text-sm";
const iconButton = "flex size-11 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-paper hover:text-ink aria-pressed:bg-ink aria-pressed:text-white disabled:opacity-40";

/** The preview's "browser bar": screen size, where the site lives, reload, open. */
export function PreviewControls({ t, url, liveUrl, onReload, device, className = "" }: ControlsProps) {
  const isHttp = !!url && url.startsWith("https://");
  return (
    <div className={`flex min-w-0 items-center gap-1 ${className}`}>
      {device && (
        <div className="flex shrink-0 gap-1" role="group" aria-label={t.previewTitle}>
          {(["phone", "desktop"] as const).map((d) => (
            <button key={d} type="button" aria-pressed={device.value === d} title={d === "phone" ? t.previewPhone : t.previewDesktop} onClick={() => device.onChange(d)} className={iconButton}>
              {d === "phone" ? <Smartphone aria-hidden="true" className="size-5" /> : <Monitor aria-hidden="true" className="size-5" />}
              <span className="sr-only">{d === "phone" ? t.previewPhone : t.previewDesktop}</span>
            </button>
          ))}
        </div>
      )}
      {liveUrl ? (
        <a href={liveUrl} target="_blank" rel="noopener noreferrer" className={`${pill} font-medium text-ink hover:bg-sunken ${device ? "max-xl:hidden" : ""}`}>
          <Globe aria-hidden="true" className="size-4 shrink-0" />
          <span className="truncate underline underline-offset-4">{liveUrl.replace(/^https:\/\//, "")}</span>
        </a>
      ) : (
        <p className={`${pill} text-ink-muted ${device ? "max-xl:hidden" : ""}`}>
          <Lock aria-hidden="true" className="size-4 shrink-0" />
          <span className="truncate">{t.previewPrivate}</span>
        </p>
      )}
      <button type="button" onClick={onReload} disabled={!url} title={t.previewReload} className={iconButton}>
        <RotateCw aria-hidden="true" className="size-5" />
        <span className="sr-only">{t.previewReload}</span>
      </button>
      {isHttp && (
        <a href={url} target="_blank" rel="noopener noreferrer" title={t.previewOpen} className={iconButton}>
          <ExternalLink aria-hidden="true" className="size-5" />
          <span className="sr-only">{t.previewOpen}</span>
        </a>
      )}
    </div>
  );
}

interface Props {
  t: Messages["builder"];
  /** What to show: see previewView(). */
  view: PreviewView;
  url: string | null;
  liveUrl: string | null;
  /** The AI is changing the site on screen ("Updating your site..." over the live preview). */
  working: boolean;
  /** The running request's progress, for the first-build placeholder. */
  timeline: Timeline | null;
  onRetry: () => void;
  onReload: () => void;
  /** From a failed first build: back to the message box. */
  onBackToChat: () => void;
  reloadKey: number;
  device: Device;
  /** A first build has built successfully: load the frame now, under the placeholder, so the reveal is instant. */
  warm: boolean;
  /** Just started from a template: its sections, played as a build once before the site shows. */
  setup?: string[] | null;
}

type Reveal = "none" | "hold" | "fade";
/** Most previews load in a second or two; past this the site is shown anyway. */
const HOLD_MAX_MS = 10_000;
const FADE_MS = 500;

export const PreviewPanel = memo(function PreviewPanel({ t, view, url, liveUrl, working, timeline, onRetry, onReload, onBackToChat, reloadKey, device, warm, setup }: Props) {
  // Template start: "run" while the parts tick off, "fade" once they have and the site has loaded.
  const [setupState, setSetupState] = useState<"run" | "fade" | "off">(setup ? "run" : "off");
  const [ticked, setTicked] = useState(false);
  const onTicked = useCallback(() => setTicked(true), []);
  const endSetup = useCallback(() => {
    setSetupState("fade");
    // Played once: a reload shows the site straight away.
    const u = new URL(location.href);
    if (u.searchParams.has("setup")) {
      u.searchParams.delete("setup");
      history.replaceState(history.state, "", u);
    }
  }, []);
  // The first build just saved: the frame loads the new site under the placeholder, which fades
  // out once it has loaded, so the starter template never flashes on screen.
  const frameKey = `${url}-${reloadKey}`;
  // The frame that last finished loading (it may have loaded under the placeholder already).
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [prevView, setPrevView] = useState(view);
  const [reveal, setReveal] = useState<Reveal>("none");
  useEffect(() => {
    const ric = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500));
    ric(() => void loadPlaceholder().catch(() => undefined));
  }, []);
  if (view !== prevView) {
    setPrevView(view);
    setReveal(prevView === "building" && view === "live" ? (loadedKey === frameKey ? "fade" : "hold") : "none");
  }
  // The request's last progress, still shown while the finished site loads underneath.
  const [lastTimeline, setLastTimeline] = useState(timeline);
  if (timeline && timeline !== lastTimeline) setLastTimeline(timeline);
  useEffect(() => {
    if (reveal === "none") return;
    const id = setTimeout(() => setReveal(reveal === "hold" ? "fade" : "none"), reveal === "hold" ? HOLD_MAX_MS : FADE_MS);
    return () => clearTimeout(id);
  }, [reveal]);
  const loaded = useCallback(() => {
    setLoadedKey(frameKey);
    setReveal((r) => (r === "hold" ? "fade" : r));
  }, [frameKey]);
  // A page that loads at once (same-origin, e.g. about:blank in tests) can finish before React
  // listens: check on mount too. Cross-origin frames throw or are still on their first blank page.
  const frameRef = useCallback(
    (f: HTMLIFrameElement | null) => {
      try {
        if (f?.contentDocument?.readyState === "complete" && f.contentWindow?.location.href === f.src) loaded();
      } catch {
        // Cross-origin: onLoad will say.
      }
    },
    [loaded],
  );

  // The parts are ticked and the site has loaded (or it is taking long: show what there is).
  const siteLoaded = loadedKey === frameKey;
  useEffect(() => {
    if (setupState !== "run" || !ticked) return;
    const ready = siteLoaded || view === "error" || view === "paused";
    const id = setTimeout(endSetup, ready ? 0 : HOLD_MAX_MS);
    return () => clearTimeout(id);
  }, [setupState, ticked, siteLoaded, view, endSetup]);
  useEffect(() => {
    if (setupState !== "fade") return;
    const id = setTimeout(() => setSetupState("off"), FADE_MS);
    return () => clearTimeout(id);
  }, [setupState]);
  const settingUp = setupState !== "off" && !!setup;

  // Phones only (on large screens the chat's progress card has the one status line): the step,
  // or what went wrong, said once when it changes.
  const shownTimeline = timeline ?? lastTimeline;
  const announce = view === "building" && shownTimeline ? announcedStep(t, shownTimeline) : view === "failed" ? t.previewFirstFailed : reveal !== "none" ? t.tlReady : "";

  // A phone-shaped frame on big screens; on a phone the preview simply fills the screen.
  const shell =
    device === "phone"
      ? "phone-frame h-full w-[390px] max-w-full rounded-xl border border-line lg:my-auto lg:max-h-[844px] lg:rounded-[2.25rem] lg:border-[10px] lg:border-device lg:shadow-2xl"
      : "h-full w-full rounded-xl border border-line shadow-lg";
  const live = view === "live" && url;
  const frame = url && (live || (view === "building" && warm));
  // Under the placeholder: loading, but out of reach of taps, keyboards and screen readers.
  const hidden = !live || reveal === "hold" || setupState === "run";
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-paper">
      <PreviewControls t={t} url={live ? url : null} liveUrl={liveUrl} onReload={onReload} className="border-b border-line bg-white px-2 py-1 lg:hidden" />
      <p role="status" className="sr-only lg:hidden">
        {announce}
      </p>
      <div className="flex min-h-0 flex-1 items-stretch justify-center overflow-auto bg-[radial-gradient(var(--gojo-line)_1px,transparent_1px)] bg-[size:18px_18px] p-3 lg:p-6">
        {live || view === "building" || (settingUp && view === "loading") ? (
          <div className={`relative flex min-h-[480px] flex-col overflow-hidden bg-white ${shell}`}>
            {frame && (
              <iframe
                ref={frameRef}
                key={frameKey}
                src={url}
                title={t.previewTitle}
                onLoad={loaded}
                inert={hidden}
                aria-hidden={hidden || undefined}
                tabIndex={hidden ? -1 : undefined}
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                className="min-h-0 w-full flex-1 bg-white"
              />
            )}
            {live && working && reveal === "none" && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex flex-col justify-between">
                <span className="block h-1 overflow-hidden bg-sunken">
                  <span className="progress-slide block h-full w-1/3 rounded-full bg-ink" />
                </span>
                <span className="mb-4 self-center rounded-full bg-ink px-4 py-2 text-sm font-medium text-white shadow-lg">{t.previewUpdating}</span>
              </div>
            )}
            {(view === "building" || reveal !== "none") && <BuildPlaceholder t={t} device={device} timeline={shownTimeline} fading={reveal === "fade"} />}
            {settingUp && <TemplateSetup t={t} device={device} sections={setup} fading={setupState === "fade"} onTicked={onTicked} onSkip={endSetup} />}
          </div>
        ) : view === "loading" ? (
          <div role="status" className="flex w-full max-w-[390px] flex-col items-center gap-4 self-center">
            <SiteSkeleton />
            <p className="text-center text-ink-muted">{t.previewLoading}</p>
          </div>
        ) : view === "paused" ? (
          <div className="flex w-full max-w-[390px] flex-col items-center justify-center gap-4 self-center rounded-[2rem] border-2 border-dashed border-line bg-white/70 px-6 py-16 text-center">
            <Image src="/brand/mark.svg" alt="" width={56} height={56} className="size-14 opacity-80" />
            <p className="max-w-[32ch] text-ink-muted">{t.previewPaused}</p>
          </div>
        ) : view === "error" || view === "failed" ? (
          <div className="flex max-w-md flex-col items-center gap-3 self-center rounded-2xl border border-line bg-white p-6 text-center text-ink-muted" role={view === "error" ? "alert" : undefined}>
            <p>{view === "error" ? t.previewError : t.previewFirstFailed}</p>
            <button type="button" onClick={view === "error" ? onRetry : onBackToChat} className="min-h-11 rounded-lg border border-line bg-white px-4 font-medium text-ink hover:border-faint text-sm lg:min-h-9">
              {view === "error" ? t.retry : t.previewBackToChat}
            </button>
          </div>
        ) : (
          <div className="flex w-full max-w-[390px] flex-col items-center justify-center gap-4 self-center rounded-[2rem] border-2 border-dashed border-line bg-white/70 px-6 py-16 text-center">
            <Image src="/brand/mark.svg" alt="" width={56} height={56} className="size-14 opacity-80" />
            <p className="max-w-[28ch] text-ink-muted">{t.previewEmpty}</p>
          </div>
        )}
      </div>
    </div>
  );
});

/** The outline of a site (bar, headline, picture, cards) while the real one is on its way. */
function SiteSkeleton() {
  return (
    <div aria-hidden="true" className="flex w-full flex-col gap-4 rounded-[2rem] border border-line bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <div className="skeleton h-6 w-24 rounded-full" />
        <div className="skeleton size-8 rounded-lg" />
      </div>
      <div className="skeleton mt-2 h-7 w-4/5 rounded-lg" />
      <div className="skeleton h-7 w-3/5 rounded-lg" />
      <div className="skeleton h-4 w-full rounded" />
      <div className="skeleton h-4 w-2/3 rounded" />
      <div className="skeleton h-11 w-36 rounded-xl" />
      <div className="skeleton h-40 w-full rounded-2xl" />
      <div className="grid grid-cols-2 gap-3">
        <div className="skeleton h-20 rounded-xl" />
        <div className="skeleton h-20 rounded-xl" />
      </div>
    </div>
  );
}
