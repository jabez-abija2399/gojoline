import { lazy, Suspense, useRef, useState } from "react";
import { SectionHead } from "../components/SectionHead";
import { useSite } from "../lib/context";
import { postDates } from "../lib/posts";
import { EMPTY_SHOWN, formatAverage } from "../lib/reviews";
import type { Lang, ReviewsSection } from "../lib/types";

/*
 * Customer reviews: the ones the owner approved, baked into the page at publish (never written by
 * the AI), with their average once three have a rating. "Write a review" loads the form and its
 * API code in their own chunk. Sites without a reviews section get an empty stand-in for this file
 * (scripts/only-used-styles.ts).
 */

const WORDS = {
  en: {
    write: "Write a review",
    loading: "Loading…",
    none: "No reviews yet. Be the first to write one.",
    average: "{avg} out of 5",
    count: "{n} reviews",
    one: "1 review",
    stars: "{n} out of 5 stars",
    reply: "Reply from {business}",
    trust: "Reviews are from customers and approved by {business}.",
  },
  am: {
    write: "ግምገማ ይጻፉ",
    loading: "በመጫን ላይ…",
    none: "እስካሁን ግምገማ የለም። የመጀመሪያው ይሁኑ።",
    average: "ከ5 {avg}",
    count: "{n} ግምገማዎች",
    one: "1 ግምገማ",
    stars: "ከ5 ኮከቦች {n}",
    reply: "የ{business} ምላሽ",
    trust: "ግምገማዎቹ ከደንበኞች የመጡ ሲሆን {business} አጽድቋቸዋል።",
  },
} satisfies Record<Lang, Record<string, string>>;

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));

// The form and the API code it uses are fetched together, only when a visitor wants to write.
const loadForm = () => Promise.all([import("../components/ReviewForm"), import("../lib/review-api")]).then(([m]) => m);
const ReviewForm = lazy(loadForm);

/** Five stars, the given number filled; read out as "4 out of 5 stars". */
function Stars({ n, label }: { n: number; label: string }) {
  return (
    <span role="img" aria-label={label} className="reviews-stars inline-flex text-lg leading-none tracking-wide text-primary">
      <span aria-hidden="true">{"★".repeat(n)}</span>
      <span aria-hidden="true" className="opacity-30">{"★".repeat(5 - n)}</span>
    </span>
  );
}

export function Reviews({ section }: { section: ReviewsSection }) {
  const { text, lang, site } = useSite();
  const w = WORDS[lang];
  const shown = section.shown ?? EMPTY_SHOWN;
  const business = text(site.name);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const start = () => {
    setPending(true);
    void loadForm().then(() => setPending(false), () => setPending(false));
    setOpen(true);
  };
  return (
    <section id={section.id ?? "reviews"} className="section">
      <div className="container-site flex flex-col gap-8 md:gap-10">
        <SectionHead eyebrow={section.eyebrow} heading={section.heading} intro={section.intro}>
          {shown.average !== null && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Stars n={Math.round(shown.average)} label={fill(w.stars, { n: formatAverage(shown.average) })} />
              <span className="font-semibold">{fill(w.average, { avg: formatAverage(shown.average) })}</span>
              <span className="text-muted">{shown.count === 1 ? w.one : fill(w.count, { n: shown.count })}</span>
            </p>
          )}
        </SectionHead>
        {shown.items.length > 0 ? (
          <ul role="list" className={`grid gap-6 ${shown.items.length > 1 ? "md:grid-cols-2" : ""}`}>
            {shown.items.map((r, i) => (
              <li key={i}>
                <figure className="flex h-full flex-col gap-3 rounded-site border border-line bg-surface p-6">
                  {r.rating && <Stars n={r.rating} label={fill(w.stars, { n: r.rating })} />}
                  <blockquote lang={r.lang} className="whitespace-pre-line [overflow-wrap:anywhere]">{r.text}</blockquote>
                  <figcaption className="mt-auto flex flex-wrap gap-x-2 text-sm">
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
        ) : (
          <p className="text-muted">{w.none}</p>
        )}
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted">{fill(w.trust, { business })}</p>
          {!open && (
            <button ref={opener} type="button" className="btn btn-outline" onClick={start} onPointerEnter={() => void loadForm()} aria-busy={pending || undefined}>
              {pending ? w.loading : w.write}
            </button>
          )}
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
