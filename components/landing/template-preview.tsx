"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { ExternalLink, Languages, Lock, Monitor, Smartphone } from "lucide-react";
import type { PreviewPage } from "@/lib/landing/template-preview";

export interface PreviewLabels {
  pages: string;
  view: string;
  desktop: string;
  phone: string;
  /** "{page} · {n} sections" */
  pageHeading: string;
  /** "{name}, live": the frame's accessible name */
  liveTitle: string;
  openTab: string;
  /** "Example address", read before the address bar's text. */
  address: string;
  /** "Sections on this page" */
  sectionsLabel: string;
  /** "{page} page, scroll to see it all" */
  screenLabel: string;
  /** "Site language": the group that switches the example between English and Amharic. */
  siteLanguage: string;
  /** Each language in its own words ("English", "አማርኛ"). */
  langNames: Record<"en" | "am", string>;
  /** The caption under the device: "Example site, shown as on a phone" / "… on a computer". */
  examplePhone: string;
  exampleComputer: string;
  kinds: Record<string, string>;
}

const WIDE = "(min-width: 1024px)";
const subscribe = (cb: () => void) => {
  const mq = matchMedia(WIDE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

/**
 * The template's real site, running (the live demo): scroll it, tap anything, change page and
 * language inside it. A large screen sees it in a monitor, a phone or tablet in a phone, until the
 * visitor picks; both show the address the site would have. The section list jumps inside it.
 * A bilingual site's example switches between its languages (the visitor's first), to show the
 * same site in English and Amharic.
 */
export function TemplatePreviewer({ name, pages, host, languages, lang, t }: {
  name: string;
  pages: PreviewPage[];
  /** "bole-buna-house.gojoline.site", or null to leave the bar empty */
  host: string | null;
  /** The site's languages; with two, a switch appears. */
  languages: ("en" | "am")[];
  /** The language the example opens in. */
  lang: "en" | "am";
  t: PreviewLabels;
}) {
  const [page, setPage] = useState(0);
  const [view, setView] = useState<"auto" | "d" | "m">("auto");
  const [siteLang, setSiteLang] = useState(lang);
  // Until the visitor picks, a large screen shows the computer layout and a smaller one the phone layout.
  const wide = useSyncExternalStore(subscribe, () => matchMedia(WIDE).matches, () => false);
  const shown = view === "auto" ? (wide ? "d" : "m") : view;
  const current = pages[page] ?? pages[0]!;
  const sourceOf = (p: PreviewPage, l: "en" | "am") => p.srcs[l] ?? p.src;
  // What the frame was told to open (a page or language picked here), and where it really is
  // (the visitor can follow links and switch language inside the example, each a full page load).
  const [src, setSrc] = useState(() => sourceOf(pages[0]!, lang));
  const [livePath, setLivePath] = useState<string | null>(null);
  const showPage = (i: number) => {
    setPage(i);
    setLivePath(null);
    setSrc(sourceOf(pages[i] ?? pages[0]!, siteLang));
  };
  const showLang = (l: "en" | "am") => {
    setSiteLang(l);
    setLivePath(null);
    setSrc(sourceOf(current, l));
  };
  /** After each load inside the frame: follow its address and language (the demo is same-origin). */
  const followFrame = (frame: HTMLIFrameElement) => {
    let at: string;
    try {
      at = frame.contentWindow?.location.pathname ?? "";
    } catch {
      return;
    }
    if (!at.startsWith("/demo/")) return;
    setLivePath(at);
    const prefixed = /^\/demo\/[^/]+\/(en|am)(?:\/|$)/.exec(at)?.[1] as "en" | "am" | undefined;
    const l = prefixed && languages.includes(prefixed) ? prefixed : languages[0];
    if (l) setSiteLang(l);
  };
  const here = livePath ?? src;
  const sections = current.parts.filter((x) => x.kind !== "footer").length;
  // The demo's address without its /demo/<id> folder is the address the site would have ("/am/rooms").
  const path = here.replace(/^\/demo\/[^/]+/, "");
  const address = host ? `${host}${path}` : null;
  // Without an address we own, the bar stays as an empty, decorative shape.
  const addressBar = (size: string) =>
    address ? (
      <p className={`flex min-w-0 items-center gap-1.5 rounded-full border border-line bg-white text-ink-muted ${size}`}>
        <Lock aria-hidden="true" className="size-3.5 shrink-0" />
        <span className="sr-only">{t.address}: </span>
        <span className="truncate">{address}</span>
      </p>
    ) : (
      <span aria-hidden="true" className={`block rounded-full border border-line bg-white ${size}`} />
    );
  // The live site loads once the page runs, in the one device that shows (never twice).
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const frames = useRef<Record<"d" | "m", HTMLIFrameElement | null>>({ d: null, m: null });
  /** Scrolls the live site to section i (inside its own window, never the page). */
  const jump = (i: number) => {
    const doc = frames.current[shown]?.contentDocument;
    if (!doc) return;
    const part = current.parts[i];
    const target = part?.kind === "footer" ? doc.querySelector("footer") : doc.querySelectorAll("main > section")[i];
    target?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  };
  /** The live site inside a device screen. */
  const screen = (v: "d" | "m", height: string) => (
    <div className={`relative bg-sunken ${height}`}>
      {mounted && shown === v && (
        <iframe
          ref={(el) => {
            frames.current[v] = el;
          }}
          key={src}
          src={src}
          lang={siteLang}
          onLoad={(e) => followFrame(e.currentTarget)}
          title={t.liveTitle.replace("{name}", name)}
          className="block size-full border-0 bg-white"
        />
      )}
    </div>
  );
  const button = "inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-medium transition";
  return (
    <div data-view={view} className="group flex flex-col gap-6">
      {/* Pages first, the switches under them: side by side, a long page list had no room. */}
      <div className="flex flex-col gap-3">
        {pages.length > 1 && (
          <div role="group" aria-label={t.pages} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
            {pages.map((p, i) => (
              <button key={i} type="button" aria-pressed={i === page} onClick={() => showPage(i)} className={`${button} shrink-0 border ${i === page ? "border-ink bg-ink text-paper" : "border-line bg-white hover:border-faint"}`}>
                {p.title}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {languages.length > 1 && (
            <div role="group" aria-label={t.siteLanguage} className="flex w-fit items-center gap-1 rounded-full border border-line bg-white p-1 ps-3">
              {/* Its own icon, so it doesn't read as one four-way switch with Computer / Phone. */}
              <Languages aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
              {languages.map((l) => (
                <button key={l} type="button" lang={l} aria-pressed={siteLang === l} onClick={() => showLang(l)} className={`${button} lg:min-h-9 ${siteLang === l ? "bg-coral-soft text-ink" : "text-ink-muted hover:text-ink"}`}>
                  {t.langNames[l]}
                </button>
              ))}
            </div>
          )}
          <div role="group" aria-label={t.view} className="flex w-fit gap-1 rounded-full border border-line bg-white p-1">
            {(["d", "m"] as const).map((v) => {
              const on = view === v;
              return (
                <button key={v} type="button" aria-pressed={shown === v} onClick={() => setView(v)} className={`${button} lg:min-h-9 ${on ? "bg-coral-soft text-ink" : "text-ink-muted hover:text-ink"} ${view === "auto" ? (v === "d" ? "lg:bg-coral-soft lg:text-ink" : "max-lg:bg-coral-soft max-lg:text-ink") : ""}`}>
                  {v === "d" ? <Monitor aria-hidden="true" className="size-4" /> : <Smartphone aria-hidden="true" className="size-4" />}
                  {v === "d" ? t.desktop : t.phone}
                </button>
              );
            })}
          </div>
          <a href={here} target="_blank" rel="noopener" className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-medium text-link hover:underline">
            <ExternalLink aria-hidden="true" className="size-4" />
            <span className="max-sm:sr-only">{t.openTab}</span>
          </a>
        </div>
      </div>

      <h2 aria-live="polite" className="text-xl font-semibold">
        {t.pageHeading.replace("{page}", current.title).replace("{n}", String(sections))}
      </h2>

      {/* Computer layout: a monitor with a browser window; the page scrolls inside the screen like the real site. */}
      <div data-frame="browser" className="hidden min-w-0 lg:block group-data-[view=d]:block group-data-[view=m]:hidden">
        <div className="mx-auto max-w-[1080px]">
          <div className="relative rounded-[1.25rem] bg-device p-2 shadow-xl sm:p-3">
            <span aria-hidden="true" className="absolute top-1 left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-white/25 sm:top-1.5" />
            <div className="overflow-hidden rounded-md bg-paper">
              <div className="flex items-center gap-3 border-b border-line bg-paper px-3 py-2 sm:px-4">
                <span aria-hidden="true" className="flex shrink-0 gap-1.5">
                  <span className="size-2.5 rounded-full bg-line" />
                  <span className="size-2.5 rounded-full bg-line" />
                  <span className="size-2.5 rounded-full bg-line" />
                </span>
                {addressBar("min-h-8 flex-1 px-3 text-sm sm:mx-auto sm:max-w-md")}
                <span aria-hidden="true" className="w-[2.625rem] shrink-0 max-sm:hidden" />
              </div>
              {screen("d", "h-[clamp(18rem,58vh,40rem)]")}
            </div>
          </div>
          <div aria-hidden="true" className="mx-auto h-8 w-24 bg-device opacity-90 [clip-path:polygon(18%_0,82%_0,100%_100%,0_100%)] sm:h-10 sm:w-32" />
          <div aria-hidden="true" className="mx-auto h-2.5 w-56 rounded-full bg-device shadow-md sm:w-72" />
        </div>
      </div>

      {/* Phone layout: a phone with a camera notch and side buttons; the page scrolls inside its screen. */}
      <div data-frame="phone" className="mx-auto w-full max-w-[340px] lg:hidden group-data-[view=d]:hidden group-data-[view=m]:block">
        <div className="relative rounded-[3rem] bg-device p-2.5 shadow-xl">
          <span aria-hidden="true" className="absolute top-24 -left-1 h-10 w-1 rounded-l bg-device" />
          <span aria-hidden="true" className="absolute top-36 -left-1 h-14 w-1 rounded-l bg-device" />
          <span aria-hidden="true" className="absolute top-32 -right-1 h-20 w-1 rounded-r bg-device" />
          <div className="relative overflow-hidden rounded-[2.5rem] bg-paper">
            <span aria-hidden="true" className="absolute top-2 left-1/2 z-10 h-6 w-24 -translate-x-1/2 rounded-full bg-device" />
            <div className="flex flex-col items-center bg-paper px-4 pt-10 pb-2">{addressBar("min-h-7 w-full justify-center px-3 text-xs")}</div>
            {screen("m", "h-[min(34rem,70vh)]")}
            <div aria-hidden="true" className="flex justify-center bg-paper py-2">
              <span className="h-1 w-28 rounded-full bg-device/60" />
            </div>
          </div>
        </div>
      </div>

      {/* Said plainly under the device: an example, and which layout it shows. */}
      {/* Picked by the same CSS that picks the device, so the server's page is already right. */}
      <p data-example-note="" className="-mt-2 text-center text-sm text-ink-muted lg:hidden group-data-[view=d]:hidden group-data-[view=m]:block">
        {t.examplePhone}
      </p>
      <p data-example-note="" className="-mt-2 hidden text-center text-sm text-ink-muted lg:block group-data-[view=d]:block group-data-[view=m]:hidden">
        {t.exampleComputer}
      </p>

      {/* Every section of this page: tap one to jump to it inside the screen. */}
      <ol aria-label={t.sectionsLabel} className="grid gap-2 sm:grid-cols-2">
        {current.parts.map((part, i) => (
          <li key={i}>
            <button type="button" onClick={() => jump(i)} className="flex min-h-11 w-full items-start gap-2 rounded-xl border border-line bg-white px-3 py-2 text-start text-sm transition hover:border-faint">
              <span className="text-xs text-ink-muted tabular-nums">{String(i + 1).padStart(2, "0")}</span>
              <span className="min-w-0">
                <span className="font-semibold">{t.kinds[part.kind] ?? part.kind}</span>
                {part.heading && <span className="block text-ink-muted">{part.heading}</span>}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
