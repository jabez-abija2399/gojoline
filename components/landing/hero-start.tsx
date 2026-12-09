"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, BedDouble, Check, Coffee, Croissant, GraduationCap, Pill, Scissors, ShoppingBag, Shuffle, Sparkles, Stethoscope, UserRound, Wrench } from "lucide-react";
import { CHIPS_PER_SET } from "@/lib/landing/chips";
import { LanguageChoice, type SiteLanguages } from "@/components/builder/language-choice";
import { clearLandingPrompt, saveLandingPrompt } from "@/components/builder/start-prompt";
import type { Locale } from "@/lib/i18n/config";

/** One kind of business in the hero: a chip, its example description and a picture of its real site. */
export interface HeroSite {
  id: string;
  label: string;
  /** The real example site's name. */
  name: string;
  /** What an owner of this kind of business might write. */
  prompt: string;
  /** The prompt with its key words in [brackets]: the empty box's example, key words underlined. */
  marked: string;
  /** The top of the real site at phone width (520 × 933). */
  shot: { src: string; width: number; height: number };
}

export interface HeroText {
  chipsLabel: string;
  promptLabel: string;
  placeholder: string;
  build: string;
  langTitle: string;
  langEn: string;
  langAm: string;
  langBoth: string;
  /** Read to screen readers when a chip is picked; {name}. */
  picked: string;
  /** The same when the box keeps the visitor's own words; {name}. */
  pickedKept: string;
  /** The picture's label; {name}. */
  mockLabel: string;
  ready: string;
  /** The button that shows the next set of chips. */
  otherIdeas: string;
  /** Read to screen readers after it; {list}. */
  setShown: string;
}

const SITE_ICONS = { cafe: Coffee, hotel: BedDouble, clinic: Stethoscope, shop: ShoppingBag, personal: UserRound, salon: Scissors, school: GraduationCap, garage: Wrench, bakery: Croissant, pharmacy: Pill } as const;
/**
 * The top of the home page (docs/DECISIONS.md, Phase 1): one box to describe your business, with
 * chips for common trades that fill it in, and beside it a still picture of what Gojoline makes:
 * the owner's message and the real site for it. Nothing plays by itself. Sending the box keeps the
 * description (start-prompt.ts) while the visitor signs in, then their first site builds.
 * The script-light home page drives the same markup (lib/landing/lite/client/stage.ts).
 */
export function HeroStart({ locale, sites, t, intro, trust, signedIn = false }: { locale: Locale; sites: HeroSite[]; t: HeroText; intro: React.ReactNode; trust: React.ReactNode; signedIn?: boolean }) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [set, setSet] = useState(0);
  const sets = Math.ceil(sites.length / CHIPS_PER_SET);
  // What screen readers hear after a chip or "More examples".
  const [status, setStatus] = useState("");
  const [text, setText] = useState("");
  const [languages, setLanguages] = useState<SiteLanguages>([locale]);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  // A description from an earlier visit to this page is dropped: only this visit's counts.
  useEffect(clearLandingPrompt, []);
  // A link to a part of this page (/en#faq): the section can stream in after the browser looked for
  // it, leaving the visitor at the top. Go there once the page is whole (the script-light page needs no help).
  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id || window.scrollY > 0) return;
    const frame = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, []);

  const site = sites[index]!;
  const next = `/${locale}/build`;
  const pick = (i: number) => {
    setIndex(i);
    // Never replace the visitor's own words: only an empty box or an earlier example.
    const fill = !text.trim() || sites.some((x) => x.prompt === text);
    if (fill) setText(sites[i]!.prompt);
    setStatus((fill ? t.picked : t.pickedKept).replace("{name}", sites[i]!.name));
  };
  const nextSet = () => {
    const n = (set + 1) % sets;
    setSet(n);
    const shown = sites.slice(n * CHIPS_PER_SET, (n + 1) * CHIPS_PER_SET).map((s) => s.label);
    setStatus(t.setShown.replace("{list}", shown.join(", ")));
  };

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 sm:px-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-center lg:gap-12">
      <div className="flex min-w-0 flex-col gap-5">
        {intro}
        <div className="rounded-[30px] border border-line bg-paper p-1.5 shadow-[0_24px_70px_-28px_rgb(18_18_18/0.35)]">
          <form
            data-stage-form=""
            data-signed-in={signedIn ? "" : undefined}
            action={signedIn ? next : `/${locale}/sign-in`}
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) saveLandingPrompt({ text, languages });
              router.push(signedIn ? next : `/${locale}/sign-in?next=${next}`);
            }}
            className="flex w-full min-w-0 flex-col gap-1 rounded-3xl border border-line bg-white p-2 text-start has-[textarea:focus-visible]:outline has-[textarea:focus-visible]:outline-3 has-[textarea:focus-visible]:outline-offset-2 has-[textarea:focus-visible]:outline-link"
          >
            <input type="hidden" name="next" value={next} />
            {/* Common trades: each fills the box with an example and shows its real site. Phones swipe
                through all of them (the row fades at the edge); larger screens show five at a time. */}
            <div role="group" data-stage-chips="" aria-label={t.chipsLabel} className="chips-scroll -mx-2 flex items-center gap-2 overflow-x-auto px-2 py-1.5 max-sm:[mask-image:linear-gradient(to_right,#000_85%,transparent)] sm:flex-wrap sm:overflow-visible">
              {sites.map((s, i) => {
                const Icon = SITE_ICONS[s.id as keyof typeof SITE_ICONS] ?? Sparkles;
                return (
                  <button key={s.id} type="button" data-stage-chip={i} data-off={Math.floor(i / CHIPS_PER_SET) !== set ? "" : undefined} aria-pressed={i === index} onClick={() => pick(i)} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-line bg-white ps-3 pe-4 text-sm font-medium text-ink transition-colors hover:border-faint aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white sm:data-off:hidden lg:min-h-9">
                    <Icon aria-hidden="true" className="size-4 shrink-0" />
                    {s.label}
                  </button>
                );
              })}
              {sets > 1 && (
                <button type="button" data-stage-shuffle="" onClick={nextSet} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-line px-3 text-sm font-medium text-ink transition-colors hover:border-faint max-sm:hidden lg:min-h-9">
                  <Shuffle aria-hidden="true" className="size-4" />
                  {t.otherIdeas}
                </button>
              )}
            </div>
            <p role="status" data-stage-status="" className="sr-only">
              {status}
            </p>
            <label htmlFor="hero-prompt" className="sr-only">
              {t.promptLabel}
            </label>
            <div className="grid">
              {/* The empty box shows an example in an owner's words, its key words underlined.
                  Each business's example is in the page; the picked one shows while the box is empty.
                  Example and box share one grid cell, so a long example (Amharic, 320 px) makes the box taller. */}
              {sites.map((s, k) => (
                <p key={s.id} data-stage-example={k} hidden={!!text || k !== index} aria-hidden="true" className="pointer-events-none px-3 pt-3 pb-2 text-lg text-ink-muted [grid-area:1/1]">
                  {s.marked.split(/(\[[^\]]+\])/).map((part, i) =>
                    part.startsWith("[") ? (
                      <span key={i} className="text-ink underline decoration-coral decoration-2 underline-offset-4">
                        {part.slice(1, -1)}
                      </span>
                    ) : (
                      part
                    ),
                  )}
                </p>
              ))}
              <textarea
                ref={boxRef}
                id="hero-prompt"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
                }}
                rows={3}
                maxLength={4000}
                placeholder={t.placeholder}
                className="relative block max-h-56 min-h-28 w-full [grid-area:1/1] resize-none rounded-2xl bg-transparent px-3 pt-3 pb-2 text-lg [field-sizing:content] placeholder:text-transparent focus-visible:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 p-1">
              <LanguageChoice compact title={t.langTitle} labels={{ en: t.langEn, am: t.langAm, both: t.langBoth }} value={languages} onChange={setLanguages} name="hero-languages" />
              <button type="submit" className="group ms-auto inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-coral ps-5 pe-2 text-lg font-semibold text-on-coral transition hover:bg-coral-hover max-sm:w-full">
                {t.build}
                <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-full bg-ink text-white transition-transform group-hover:-translate-y-0.5">
                  <ArrowUp className="size-4" strokeWidth={3} />
                </span>
              </button>
            </div>
          </form>
        </div>
        {trust}
      </div>

      {/* What Gojoline makes from a message like that: still, so it costs nothing on a slow connection. */}
      <figure data-stage-figure="" role="img" aria-label={t.mockLabel.replace("{name}", site.name)} className="relative mx-auto flex w-full max-w-sm flex-col gap-3">
        {sites.map((s, i) => (
          <div key={s.id} data-stage-mock={i} hidden={i !== index} aria-hidden="true" className="flex flex-col gap-3">
            <p className="ms-auto max-w-[88%] rounded-2xl rounded-ee-sm bg-ink px-4 py-2.5 text-white">{s.prompt}</p>
            <div className="mx-auto w-52 rounded-[2rem] bg-device p-2 shadow-[0_30px_70px_-30px_rgb(18_18_18/0.6)] sm:w-60">
              <div className="overflow-hidden rounded-[1.5rem] bg-white">
                <Image src={s.shot.src} alt="" width={s.shot.width} height={s.shot.height} sizes="(min-width: 640px) 224px, 192px" loading={i === 0 ? "eager" : "lazy"} className="block aspect-[520/933] h-auto w-full object-cover object-top" />
              </div>
            </div>
            <p className="mx-auto flex w-fit items-center gap-2 rounded-full border border-line bg-white px-3 py-1.5 text-sm font-medium text-ink">
              <span className="flex size-5 items-center justify-center rounded-full bg-lagoon text-white">
                <Check className="size-3.5" strokeWidth={3} />
              </span>
              {s.name} · {t.ready}
            </p>
          </div>
        ))}
      </figure>
    </div>
  );
}
