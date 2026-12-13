import Link from "next/link";
import { ArrowRight, ExternalLink } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { entryLang, homeSites } from "@/lib/growth/home-sites";
import { showcaseList } from "@/lib/growth/showcase-cache";
import type { ShowcaseEntry } from "@/lib/growth/showcase";
import { reportError } from "@/lib/observability/report";
import { Eyebrow } from "./eyebrow";

/** A slow database never holds the home page: the strip is left out instead. */
const WAIT_MS = 1500;

async function realSites(): Promise<ShowcaseEntry[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), WAIT_MS);
  });
  try {
    const list = await Promise.race([showcaseList(), late]);
    return list ? homeSites(list) : [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * "Made with Gojoline" (redesign Phase 5, proof once it is real): live sites whose owners agreed to
 * be shown on the home page, each with the owner's own photo, its name and area, marked Live. On
 * its own tinted band so it never reads as more of the examples above, and absent until there are
 * enough real ones: never filled with examples.
 */
export async function MadeWith({ t, locale }: { t: Messages; locale: Locale }) {
  let sites: ShowcaseEntry[];
  try {
    sites = await realSites();
  } catch (e) {
    // The home page never fails for this: the strip is simply left out.
    reportError("home showcase failed", e);
    return null;
  }
  if (sites.length === 0) return null;
  const s = t.growth.showcase;
  const host = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");
  return (
    <section
      id="made-with"
      aria-labelledby="made-with-title"
      className="below-fold bg-sunken px-4 py-16 [contain-intrinsic-size:auto_680px] sm:px-6 md:py-24 md:[contain-intrinsic-size:auto_1150px]"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <Eyebrow>{s.homeEyebrow}</Eyebrow>
          <h2 id="made-with-title" className="max-w-[22ch] text-3xl display text-balance sm:text-5xl">
            {s.homeTitle}
          </h2>
          <p className="max-w-[56ch] text-ink-muted sm:text-lg">{s.homeIntro}</p>
        </div>
        {/* Phones: one row to swipe, like the examples above, so the strip costs one screen. */}
        {/* Three cards sit in one row from tablet width; six in rows of two, then three. */}
        <ul aria-labelledby="made-with-title" className={`chips-scroll -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 -my-2 px-4 py-2 sm:mx-0 sm:my-0 sm:py-0 sm:grid sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 ${sites.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-3"}`}>
          {sites.map((e) => (
            <li key={e.siteId} className="w-[78%] shrink-0 snap-start sm:w-auto">
              <a href={e.url} target="_blank" rel="noopener ugc" data-track="showcase_site" className="group flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-white transition-shadow hover:shadow-lg">
                <span className="relative block aspect-[16/10] overflow-hidden bg-sunken">
                  {/* eslint-disable-next-line @next/next/no-img-element -- our own ~640 px WebP, already sized; next/image would only re-encode it. */}
                  <img src={`/api/showcase/image/${e.thumb!.key}`} alt="" width={e.thumb!.width} height={e.thumb!.height} loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
                  {/* Where the examples say "Example": a real site says Live. */}
                  <span className="absolute start-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-paper/95 px-2.5 py-1 text-sm font-semibold text-ink">
                    <span aria-hidden="true" className="size-1.5 rounded-full bg-lagoon" />
                    {s.liveBadge}
                  </span>
                </span>
                <span className="flex flex-1 flex-col gap-1 p-4">
                  <span className="font-semibold text-ink [overflow-wrap:anywhere]" lang={entryLang(e)}>
                    {e.name}
                  </span>
                  {e.place ? (
                    <span className="text-sm text-ink-muted" lang={entryLang(e)}>
                      {e.place}
                    </span>
                  ) : null}
                  <span className="mt-auto inline-flex items-center gap-1.5 pt-2 text-sm text-ink-muted" dir="ltr">
                    <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
                    <span className="truncate">{host(e.url)}</span>
                  </span>
                  <span className="sr-only"> {s.newTab}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
        <Link href={`/${locale}/showcase`} className="group mx-auto inline-flex min-h-11 items-center gap-1 font-medium text-link underline-offset-4 hover:underline">
          {s.homeSeeAll}
          <ArrowRight aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-1 rtl:rotate-180" />
        </Link>
      </div>
    </section>
  );
}
