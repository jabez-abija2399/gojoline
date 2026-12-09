import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import type { PresetId } from "@/lib/template/presets";
import { Eyebrow } from "./eyebrow";

/** Six common trades, each a real template. */
// Trades only, none religious: church and mosque sites sit side by side in /templates.
const IDS = ["cafe", "hotel", "clinic", "shop", "salon", "school"] as const satisfies readonly PresetId[];

/**
 * "What you'll get": real sites by trade, each marked as an example, and what we measured on our
 * own test builds, as plain words (no counting animation).
 */
export function Examples({ t, names, locale }: { t: Messages["landing"]; names: Messages["builder"]["templates"]; locale: Locale }) {
  const e = t.examples;
  return (
    <section id="examples" aria-labelledby="examples-title" className="below-fold px-4 py-16 sm:px-6 md:py-24">
      <div className="mx-auto flex max-w-6xl flex-col gap-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <Eyebrow>{e.eyebrow}</Eyebrow>
          <h2 id="examples-title" className="max-w-[22ch] text-3xl display text-balance sm:text-5xl">
            {e.title}
          </h2>
          <p className="max-w-[56ch] text-ink-muted sm:text-lg">{e.intro}</p>
        </div>
        {/* Phones: one row to swipe (the next card peeks in), so six sites cost one screen, not six. */}
        <ul aria-label={t.gallery.listLabel} className="chips-scroll -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 -my-2 px-4 py-2 sm:mx-0 sm:my-0 sm:py-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3">
          {IDS.map((id) => (
            <li key={id} className="w-[78%] shrink-0 snap-start sm:w-auto">
              <Link href={`/${locale}/templates/${id}`} className="group flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-white transition-shadow hover:shadow-lg">
                <span className="relative block aspect-[16/10] overflow-hidden bg-sunken">
                  <Image src={`/templates/${id}/${locale}-card.webp`} alt="" width={640} height={400} unoptimized loading="lazy" className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.02]" />
                  <span className="absolute start-3 top-3 rounded-full bg-paper/95 px-2.5 py-1 text-xs font-semibold text-ink">{e.badge}</span>
                </span>
                <span className="flex flex-col gap-1 p-4">
                  <span className="font-semibold text-ink">{names[id]}</span>
                  <span className="text-sm text-ink-muted">{t.gallery.about[id]}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <Link href={`/${locale}/templates?all=1`} className="group mx-auto inline-flex min-h-11 items-center gap-1 font-medium text-link underline-offset-4 hover:underline">
          {t.nav.seeTemplates}
          <ArrowRight aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-1 rtl:rotate-180" />
        </Link>
        {/* Measured, never invented: the same numbers the guide and FAQ use. */}
        <div className="flex flex-col items-center gap-3 border-t border-line pt-8">
          <ul aria-label={t.proofTitle} className="grid w-full grid-cols-2 gap-x-4 gap-y-6 text-center lg:grid-cols-4">
            {t.proof.map((p) => (
              <li key={p.label} className="flex flex-col gap-1">
                <span className="whitespace-nowrap text-[clamp(1.6rem,3vw,2.25rem)] display text-ink">{p.value}</span>
                <span className="text-sm text-ink-muted">{p.label}</span>
              </li>
            ))}
          </ul>
          <p className="text-center text-sm text-ink-muted">{t.proofNote}</p>
        </div>
      </div>
    </section>
  );
}
