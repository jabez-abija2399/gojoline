import { lazy, Suspense, useRef, useState } from "react";
import { SectionHead } from "../components/SectionHead";
import { useSite } from "../lib/context";
import { postDates } from "../lib/posts";
import { EMPTY_SHOWN, formatAverage } from "../lib/reviews";
import type { Lang, ReviewsSection } from "../lib/types";

/*
 * Customer reviews: the ones the owner approved, baked into the page at publish (never written by
 * the AI, never marked up for search engines), the newest few first with the rest a tap away, and
 * the average of every rating customers gave (hidden reviews' too) once three have one. "Write a
 * review" loads the form and its API code in their own chunk. Sites without a reviews section get
 * an empty stand-in for this file (scripts/only-used-styles.ts). Cards take the look's testimonial
 * style (`.review`, `.review-list`).
 */

/** Reviews shown before "Show all reviews". */
export const FIRST_SHOWN = 6;

const WORDS = {
  en: {
    write: "Write a review",
    none: "No reviews yet. Be the first to write one.",
    average: "{avg} out of 5",
    ratings: "Average of {n} ratings",
    stars: "{n} out of 5 stars",
    outOf: "{n}/5",
    reply: "Reply from {business}",
    all: "Show all {n} reviews",
    loading: "Loading…",
    trust: "Reviews are from customers; {business} chooses which ones show here.",
    averageNote: "The average counts every rating customers gave, including reviews not shown.",
  },
  am: {
    write: "ግምገማ ይጻፉ",
    none: "እስካሁን ግምገማ የለም። የመጀመሪያው ይሁኑ።",
    average: "{avg} ከ5",
    ratings: "የ{n} ደረጃዎች አማካይ",
    stars: "{n} ከ5 ኮከቦች",
    outOf: "{n}/5",
    reply: "የ{business} ምላሽ",
    all: "ሁሉንም {n} ግምገማዎች አሳይ",
    loading: "በመጫን ላይ…",
    trust: "ግምገማዎቹ ከደንበኞች የመጡ ናቸው፤ እዚህ የሚታዩትን {business} ይመርጣል።",
    averageNote: "አማካዩ ደንበኞች የሰጡትን ደረጃ ሁሉ ይቆጥራል፤ ያልታዩ ግምገማዎችንም ጨምሮ።",
  },
} satisfies Record<Lang, Record<string, string>>;

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));

// The form and the API code it uses are fetched together, only when a visitor wants to write.
const loadForm = () => Promise.all([import("../components/ReviewForm"), import("../lib/review-api")]).then(([m]) => m);
const ReviewForm = lazy(loadForm);

/** Five stars, the given number filled and the rest as outlines; read out as "4 out of 5 stars". */
function Stars({ n, label }: { n: number; label: string }) {
  return (
    <span role="img" aria-label={label} className="reviews-stars inline-flex text-lg leading-none tracking-wide">
      <span aria-hidden="true" className="text-primary">{"★".repeat(n)}</span>
      <span aria-hidden="true" className="text-muted">{"☆".repeat(5 - n)}</span>
    </span>
  );
}

export function Reviews({ section }: { section: ReviewsSection }) {
  const { text, lang, site } = useSite();
  const w = WORDS[lang];
  const shown = section.shown ?? EMPTY_SHOWN;
  const business = text(site.name);
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const items = all ? shown.items : shown.items.slice(0, FIRST_SHOWN);
  const more = shown.items.length - FIRST_SHOWN;
  const writeButton = !open && (
    <button ref={opener} type="button" className="btn btn-outline" onClick={() => setOpen(true)} onPointerEnter={() => void loadForm()}>
      {w.write}
    </button>
  );
  return (
    <section id={section.id ?? "reviews"} className="section">
      <div className="container-site flex flex-col gap-8 md:gap-10">
        <SectionHead eyebrow={section.eyebrow} heading={section.heading} intro={section.intro}>
          {shown.average !== null && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Stars n={Math.round(shown.average)} label={fill(w.stars, { n: formatAverage(shown.average) })} />
              <span className="font-semibold">{fill(w.average, { avg: formatAverage(shown.average) })}</span>
              <span className="text-muted">{fill(w.ratings, { n: shown.rated })}</span>
            </p>
          )}
        </SectionHead>
        {items.length > 0 ? (
          <>
            <ul ref={list} role="list" className={`review-list grid items-start gap-6 ${items.length > 1 ? "md:grid-cols-2" : ""}`}>
              {items.map((r, i) => (
                <li key={i} tabIndex={all && i === FIRST_SHOWN ? -1 : undefined}>
                  <figure className="review flex flex-col gap-3 rounded-site border border-line bg-surface p-6">
                    {r.rating && (
                      <p className="flex items-center gap-2">
                        <Stars n={r.rating} label={fill(w.stars, { n: r.rating })} />
                        <span aria-hidden="true" className="text-sm font-semibold">{fill(w.outOf, { n: r.rating })}</span>
                      </p>
                    )}
                    <blockquote lang={r.lang} className="whitespace-pre-line [overflow-wrap:anywhere]">{r.text}</blockquote>
                    <figcaption className="flex flex-wrap gap-x-2 text-sm">
                      <span className="font-semibold [overflow-wrap:anywhere]">{r.name}</span>
                      <time dateTime={r.date} className="text-muted">{postDates(r.date, lang)[0]}</time>
                    </figcaption>
                    {r.reply && (
                      <div className="border-s-2 border-line ps-3 text-sm">
                        <p className="font-semibold">{fill(w.reply, { business })}</p>
                        <p className="whitespace-pre-line text-muted [overflow-wrap:anywhere]">{r.reply}</p>
                      </div>
                    )}
                  </figure>
                </li>
              ))}
            </ul>
            {!all && more > 0 && (
              <button
                type="button"
                className="btn btn-outline self-start"
                onClick={() => {
                  setAll(true);
                  // The first newly shown review takes focus, so keyboard and screen reader users carry on there.
                  requestAnimationFrame(() => (list.current?.children[FIRST_SHOWN] as HTMLElement | undefined)?.focus());
                }}
              >
                {fill(w.all, { n: shown.items.length })}
              </button>
            )}
          </>
        ) : (
          !open && (
            <div className="flex max-w-xl flex-col items-start gap-4 rounded-site border border-line bg-surface p-6">
              <p>{w.none}</p>
              {writeButton}
            </div>
          )
        )}
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted">{fill(w.trust, { business }) + (shown.average !== null ? ` ${w.averageNote}` : "")}</p>
          {items.length > 0 && writeButton}
          {open && (
            <Suspense fallback={<p role="status" className="text-muted">{w.loading}</p>}>
              <ReviewForm business={business} onClose={() => {
                setOpen(false);
                requestAnimationFrame(() => opener.current?.focus());
              }} />
            </Suspense>
          )}
        </div>
      </div>
    </section>
  );
}
