import { lazy, Suspense, useRef, useState, type ReactNode } from "react";
import { SectionHead } from "../components/SectionHead";
import { useSite } from "../lib/context";
import type { ReviewsSection, ShownReview } from "../lib/types";

/*
 * Customer reviews: the ones the owner approved, baked into the page at publish (never written by
 * the AI, never marked up for search engines), the newest few first with the rest a tap away, and
 * the average of every rating customers gave (hidden reviews' too) once three have one. Light on
 * the page script: the words come with the section (only the page's language, lib/review-words.ts),
 * the dates are baked, and the list is prerendered only (the browser keeps it as it is, so the
 * reviews aren't in the page's data too). "Write a review" loads the form and its API code in their
 * own chunk. Sites without a reviews section get an empty stand-in for this file
 * (scripts/only-used-styles.ts). Cards take the look's testimonial style (`.review`, `.review-list`).
 */

/** Reviews shown before "Show all reviews". */
const FIRST_SHOWN = 6;

const fill = (s: string | undefined, v: Record<string, string | number>) => (s ?? "").replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));
/** "4.6" (Amharic pages use the same digits); the same on every computer, so hydration matches. */
const one = (n: number) => n.toFixed(1);

/**
 * The prerendered list, read from the page once before React touches it: hydration keeps it as it
 * is, and if anything else on the page makes React render it afresh, the list comes back the same.
 */
const prerendered = new Map<string, string>();
function prerenderedList(sectionId: string, lang: string): string {
  if (typeof document === "undefined") return "";
  const key = `${lang}:${sectionId}`;
  // Within this section only (section ids are unique on a page: the site schema checks), never an
  // element elsewhere that happens to share an id.
  if (!prerendered.has(key)) prerendered.set(key, document.getElementById(sectionId)?.querySelector(":scope > div > [data-reviews-list]")?.innerHTML ?? "");
  return prerendered.get(key)!;
}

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

function ReviewList({ items, w, lang, business }: { items: ShownReview[]; w: Record<string, string>; lang: "en" | "am"; business: string }) {
  return (
    <ul role="list" className={`review-list grid items-start gap-6 [contain-intrinsic-size:auto_40rem] [content-visibility:auto] ${items.length > 1 ? "md:grid-cols-2" : ""}`}>
      {items.map((r, i) => (
        <li key={i} tabIndex={-1} className="focus:outline-none">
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
              <time dateTime={r.date} className="text-muted">{r.dates?.[lang] ?? r.date}</time>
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
  );
}

export function Reviews({ section }: { section: ReviewsSection }) {
  const { text, lang, site } = useSite();
  const w = section.words?.[lang] ?? {};
  const shown = section.shown ?? { items: [], count: 0, rated: 0, average: null };
  const business = text(site.name);
  const [open, setOpen] = useState(false);
  // Whether the form (its own script) has arrived and taken focus: until then the button stays,
  // busy, so focus never falls to the page while the form loads.
  const [formIn, setFormIn] = useState(false);
  const [all, setAll] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  // The prerender has the reviews; a published page's data only says how many (`listed`), and the
  // browser keeps the prerendered list as it is (the preview, without a prerender, renders them).
  const total = shown.items.length || shown.listed || 0;
  const sectionId = section.id ?? "reviews";
  const capped = all ? "" : "[&>ul>li:nth-child(n+7)]:hidden";
  let list: ReactNode = null;
  if (shown.items.length) list = <div ref={wrap} data-reviews-list className={capped}><ReviewList items={shown.items} w={w} lang={lang} business={business} /></div>;
  else if (total) list = <div ref={wrap} data-reviews-list className={capped} dangerouslySetInnerHTML={{ __html: prerenderedList(sectionId, lang) }} suppressHydrationWarning />;
  const writeButton = !formIn && (
    <button ref={opener} type="button" className="btn btn-outline" onClick={() => setOpen(true)} onPointerEnter={() => void loadForm()} {...(open ? { "aria-disabled": true, "aria-busy": true } : {})}>
      {w.write}
    </button>
  );
  return (
    <section id={section.id ?? "reviews"} className="section">
      <div className="container-site flex flex-col gap-8 md:gap-10">
        <SectionHead eyebrow={section.eyebrow} heading={section.heading} intro={section.intro}>
          {shown.average !== null && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Stars n={Math.round(shown.average)} label={fill(w.stars, { n: one(shown.average) })} />
              <span className="font-semibold">{fill(w.average, { avg: one(shown.average) })}</span>
              <span className="text-muted">{fill(w.ratings, { n: shown.rated })}</span>
            </p>
          )}
        </SectionHead>
        {total > 0 ? (
          <>
            {list}
            {!all && total > FIRST_SHOWN && (
              <button
                type="button"
                className="btn btn-outline self-start"
                onClick={() => {
                  setAll(true);
                  // The first newly shown review takes focus, so keyboard and screen reader users carry on there.
                  requestAnimationFrame(() => wrap.current?.querySelector<HTMLElement>(`ul > li:nth-child(${FIRST_SHOWN + 1})`)?.focus());
                }}
              >
                {fill(w.all, { n: total })}
              </button>
            )}
          </>
        ) : (
          !formIn && (
            <div className="flex max-w-xl flex-col items-start gap-4 rounded-site border border-line bg-surface p-6">
              <p>{w.none}</p>
              {writeButton}
            </div>
          )
        )}
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted">{fill(w.trust, { business }) + (shown.average !== null ? ` ${w.averageNote ?? ""}` : "")}</p>
          {total > 0 && writeButton}
          {open && (
            <Suspense fallback={<p role="status" className="text-muted">{w.loading}</p>}>
              <ReviewForm business={business} onReady={() => setFormIn(true)} onClose={() => {
                setOpen(false);
                setFormIn(false);
                requestAnimationFrame(() => opener.current?.focus());
              }} />
            </Suspense>
          )}
        </div>
      </div>
    </section>
  );
}
