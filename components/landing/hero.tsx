import Link from "next/link";
import { Check, PlayCircle } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { InstallApp } from "@/components/pwa/install-app";
import { HeroStart, type HeroSite, type HeroText } from "./hero-start";
import { LiteIsland } from "./lite-island";
import { StickyStartButton } from "./sticky-start-button";

/**
 * The first screen: the promise, one box to describe your business (the page's one coral action),
 * what makes starting easy, and a still picture of the site Gojoline makes for it.
 */
export function Hero({ t, locale, sites, text, install, templates, signedIn, lite = false }: { lite?: boolean; t: Messages["landing"]["hero"]; locale: Locale; sites: HeroSite[]; text: HeroText; install: Messages["pwa"]; templates: { href: string; label: string }; signedIn: boolean }) {
  const intro = (
    <div className="flex flex-col gap-3 text-center lg:text-start">
      <h1 id="hero-title" className={`relative isolate display text-balance text-[clamp(2rem,8vw,4.25rem)] ${locale === "am" ? "leading-[1.3]" : "leading-[1.08]"}`}>
        {t.titleStart}{" "}
        <span className="relative inline-block whitespace-nowrap [line-height:inherit]">
          {t.titleEnd}
          {/* A brush stroke under the promise, drawn by hand rather than ruled. */}
          <svg aria-hidden="true" focusable="false" viewBox="0 0 300 18" preserveAspectRatio="none" className="brush-draw absolute inset-x-0 -bottom-[0.12em] -z-10 h-[0.22em] w-full text-coral">
            <path d="M4 12C60 4 120 3 180 6s86 4 116 1" fill="none" stroke="currentColor" strokeWidth="9" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
        </span>
      </h1>
      <p className="mx-auto max-w-[52ch] text-ink-muted sm:text-lg lg:mx-0">{t.subtitle}</p>
    </div>
  );
  const trust = (
    <div className="flex flex-col items-center gap-3 lg:items-start">
      <ul aria-label={t.trustLabel} className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-sm font-medium text-ink lg:justify-start">
        {t.trust.map((item) => (
          <li key={item} className="flex items-center gap-1.5">
            <Check aria-hidden="true" className="size-4 shrink-0 text-lagoon" strokeWidth={3} />
            {item}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-center gap-x-5 lg:justify-start">
        {/* For visitors who'd like to see it working first: jumps to the video in "How it works". */}
        <Link href="#watch" className="inline-flex min-h-11 items-center gap-2 font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-ink">
          <PlayCircle aria-hidden="true" className="size-5 shrink-0" />
          {t.watchGuide}
        </Link>
        {/* Shown only where this browser can install the app (or on iPhone, with Safari's steps). */}
        <InstallApp t={install} className="inline-flex min-h-11 items-center gap-2 font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-ink" />
      </div>
    </div>
  );
  return (
    <>
      <section aria-labelledby="hero-title" className="relative isolate overflow-x-clip pt-6 pb-14 md:pt-10 md:pb-20">
        <div aria-hidden="true" className="hero-glow" />
        <HeroStart locale={locale} sites={sites} t={text} intro={intro} trust={trust} more={templates} signedIn={signedIn} />
        {/* Only in the script-light copy of the page: what its script needs to know. */}
        {lite && <LiteIsland sites={sites} text={text} />}
      </section>
      <StickyStartButton label={text.build} />
    </>
  );
}
