import { useState } from "react";
import { Picture } from "../components/Picture";
import { Lightbox } from "../components/Lightbox";
import { AddToOrder } from "../components/Order";
import { SoldOutLabel, soldOutMark, useSoldOut } from "../lib/availability";
import { useSite } from "../lib/context";
import { cardAnchor, hasDetailBar, photoTransition, type DetailContext } from "../lib/details";
import { formatPrice } from "../lib/i18n";
import { orderingOn } from "../lib/order";
import type { Image, Lang } from "../lib/types";

/** Only sites with card pages load these words. */
const WORDS: Record<Lang, { back: string; next: string; prev: string; more: string; photos: string; facts: string; results: string }> = {
  en: { back: "Back to {name}", next: "Next", prev: "Previous", more: "More like this", photos: "Photos", facts: "At a glance", results: "Results" },
  am: { back: "ወደ {name} ይመለሱ", next: "ቀጣይ", prev: "ያለፈው", more: "ተጨማሪ ይመልከቱ", photos: "ፎቶዎች", facts: "በአጭሩ", results: "ውጤቶች" },
};

/**
 * How each gallery photo sits so rows always fill. Phones: two across, the first one wide when the
 * count is odd. From tablets: rows of three, ending in pairs (4 = 2+2, 5 = 3+2, 7 = 3+2+2); one photo
 * fills the row.
 */
export function galleryTile(i: number, n: number): { className: string; sizes: string } {
  const wideOnPhone = n % 2 === 1 && i === 0;
  const rest = n % 3;
  const pairStart = rest === 1 ? n - 4 : rest === 2 ? n - 2 : n;
  const md = n === 1 ? 6 : i >= pairStart ? 3 : 2;
  const phone = wideOnPhone ? "col-span-2 aspect-[16/9]" : "aspect-square";
  const tablet = md === 6 ? "md:col-span-6 md:aspect-[16/9]" : md === 3 ? "md:col-span-3 md:aspect-[4/3]" : "md:col-span-2 md:aspect-square";
  // Phone values are hints below the real width (as in Picture): a 3× phone takes an 800 px file, never the 1600 px photo.
  const sizes = md === 6 ? "(min-width: 1280px) 1216px, (min-width: 768px) 100vw, 260px" : `(min-width: 768px) ${md === 3 ? 50 : 33}vw, ${wideOnPhone ? "260px" : "160px"}`;
  return { className: `${phone} ${tablet}`, sizes };
}

/**
 * A card's own page: a case study, a room, a product. Back to the card in the list first; on phones
 * the photo next (it grows out of the card the visitor tapped, so it must be on screen), then the
 * title with its facts and main action; then the story, the photos, and the next one.
 */
export function Detail({ ctx }: { ctx: DetailContext }) {
  const { text, href, lang, site } = useSite();
  const { item, parent, next, prev } = ctx;
  const ordering = orderingOn(site);
  const soldOut = useSoldOut(item.key);
  const detail = item.detail!;
  const words = WORDS[lang];
  const intro = detail.intro ?? item.description;
  const action = detail.link ?? item.action;
  const facts = detail.facts ?? [];
  const photos: Image[] = [...(item.photos ?? []), ...(detail.photos ?? [])].filter((p) => p.src);
  const [open, setOpen] = useState<number | null>(null);
  // From the home page, the list's own heading ("Our rooms") says more than "Home".
  const backName = (parent.path === "/" && text(parent.heading)) || text(parent.title) || text(parent.heading);
  // An outside link (a live website) is a quiet button: the site's own coral action stays the main one.
  const outside = action ? /^https?:/.test(action.href) : false;
  return (
    <article className="detail-page">
      <div className="container-site pt-6 md:pt-10">
        <a href={`${href(parent.path)}#${cardAnchor(detail.slug)}`} className="detail-back w-fit">
          <span aria-hidden="true">←</span> {words.back.replace("{name}", () => backName)}
        </a>
      </div>
      <div className="flex flex-col">
        <div className="container-site pt-6 md:pt-8">
          <header className="grid gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-end lg:gap-16">
            <div className="enter flex flex-col gap-4">
              {item.subtitle && <p className="eyebrow">{text(item.subtitle)}</p>}
              <h1 className="detail-title font-heading">{text(item.title)}</h1>
              {intro && <p className="max-w-[60ch] whitespace-pre-line text-lg text-muted md:text-xl">{text(intro)}</p>}
              {/* The card's short facts, unless the page has its own fuller ones. */}
              {facts.length === 0 && item.meta && item.meta.length > 0 && (
                <ul className="meta flex flex-wrap gap-x-3 gap-y-1 text-muted">
                  {item.meta.map((m, i) => (
                    <li key={i} className="meta-item">
                      {text(m)}
                    </li>
                  ))}
                </ul>
              )}
              {(item.price || action) && (
                <div className="mt-2 flex flex-wrap items-center gap-4">
                  {item.price && (
                    <p className="sold-out-large flex flex-wrap items-baseline gap-x-2" {...soldOutMark(soldOut)}>
                      <span className="font-heading text-3xl font-bold">{formatPrice(item.price, lang)}</span>
                      {item.priceNote && <span className="small-label">{text(item.priceNote)}</span>}
                      <SoldOutLabel soldOut={soldOut} lang={lang} price={formatPrice(item.price, lang)} />
                    </p>
                  )}
                  {item.price && <AddToOrder name={item.title} price={item.price} item={item.key} at={ctx.at} />}
                  {action && (
                    <a href={href(action.href)} className={`btn ${outside ? "btn-outline" : "btn-primary"}`} {...(outside ? { target: "_blank", rel: "noopener" } : {})}>
                      {text(action.label)}
                    </a>
                  )}
                </div>
              )}
            </div>
            {facts.length > 0 && (
              <dl aria-label={words.facts} className="detail-facts enter grid grid-cols-2 gap-x-6 gap-y-5" style={{ "--i": 1 } as React.CSSProperties}>
                {facts.map((f, i) => (
                  <div key={i} className="flex flex-col gap-1 border-t border-line pt-3">
                    <dt className="small-label">{text(f.label)}</dt>
                    <dd className="font-semibold">{text(f.value)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </header>
        </div>

        {item.image && (
          <div className="container-site max-md:order-first max-md:pt-4 md:mt-12">
            {/* The same name as the card's photo: the browser moves it from the list into place. */}
            <div className="overflow-hidden rounded-site" style={{ viewTransitionName: photoTransition(detail.slug) }}>
              <Picture image={item.image} priority sizes="(min-width: 1280px) 1216px, (min-width: 768px) 100vw, 260px" className="aspect-[4/3] w-full md:aspect-[16/8]" />
            </div>
          </div>
        )}
      </div>

      {detail.results && detail.results.length > 0 && (
        <section aria-label={words.results} className="container-site pt-12 md:pt-16">
          <dl className={`detail-results grid gap-x-8 gap-y-6 border-y border-line py-8 md:py-10 ${detail.results.length === 3 ? "md:grid-cols-3" : "sm:grid-cols-2"} ${detail.results.length === 4 ? "lg:grid-cols-4" : ""}`}>
            {detail.results.map((r, i) => (
              <div key={i} className="reveal flex flex-col gap-1" style={{ "--i": i } as React.CSSProperties}>
                <dt className="order-last text-muted">{text(r.label)}</dt>
                <dd className="detail-result font-heading">{text(r.value)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {detail.blocks && detail.blocks.length > 0 && (
        <div className="container-site flex flex-col gap-14 py-14 md:gap-20 md:py-20">
          {detail.blocks.map((b, i) => (
            <section key={i} className="reveal grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-12">
              {b.heading ? <h2 className="font-heading text-2xl leading-tight md:text-3xl">{text(b.heading)}</h2> : <span aria-hidden="true" />}
              <div className="flex flex-col gap-6">
                <p className="max-w-[65ch] whitespace-pre-line text-lg leading-relaxed">{text(b.body)}</p>
                {b.image?.src && <Picture image={b.image} sizes="(min-width: 768px) 66vw, 260px" className="wipe aspect-[3/2] w-full rounded-site" />}
              </div>
            </section>
          ))}
        </div>
      )}

      {detail.quote && (
        <figure className="detail-quote container-site reveal flex flex-col gap-5 pb-14 md:pb-20">
          <blockquote className="detail-quote-text font-heading">
            <p>{text(detail.quote.text)}</p>
          </blockquote>
          {(detail.quote.name || detail.quote.role) && (
            <figcaption className="text-muted">
              {detail.quote.name && <span className="font-semibold text-[var(--site-text)]">{text(detail.quote.name)}</span>}
              {detail.quote.name && detail.quote.role && <span aria-hidden="true"> · </span>}
              {detail.quote.role && text(detail.quote.role)}
            </figcaption>
          )}
        </figure>
      )}

      {photos.length > 0 && (
        <section aria-labelledby="detail-photos" className={`container-site flex flex-col gap-6 pb-14 md:pb-20 ${detail.blocks?.length ? "" : "pt-14 md:pt-20"}`}>
          <h2 id="detail-photos" className="font-heading text-2xl md:text-3xl">
            {words.photos}
          </h2>
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-6 md:gap-4">
            {photos.map((p, i) => {
              const tile = galleryTile(i, photos.length);
              return (
                <li key={i} className={tile.className}>
                  <button type="button" onClick={() => setOpen(i)} className="zoom block size-full overflow-hidden rounded-site" aria-label={`${text(p.alt)} (${i + 1}/${photos.length})`}>
                    <Picture image={p} sizes={tile.sizes} className="size-full" />
                  </button>
                </li>
              );
            })}
          </ul>
          <Lightbox images={photos} index={open} onChange={setOpen} onClose={() => setOpen(null)} />
        </section>
      )}

      {next && (
        <nav aria-label={words.more} className="border-t border-line">
          <div className={`container-site grid ${prev ? "md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]" : ""}`}>
            {prev && (
              <a href={href(prev.path)} className="detail-prev flex flex-col justify-center gap-2 border-b border-line py-8 md:border-e md:border-b-0 md:py-16 md:pe-8">
                <span className="small-label">
                  <span aria-hidden="true">←</span> {words.prev}
                </span>
                <span className="font-heading text-2xl leading-tight font-bold md:text-3xl">{text(prev.title)}</span>
              </a>
            )}
            <a href={href(next.path)} className={`detail-next group grid items-center gap-6 py-12 md:grid-cols-[minmax(0,1fr)_16rem] md:py-16 ${prev ? "md:ps-10" : ""}`}>
              <span className="flex flex-col gap-2">
                <span className="small-label">
                  {words.next} <span aria-hidden="true">→</span>
                </span>
                <span className="detail-next-title font-heading">{text(next.title)}</span>
                {next.subtitle && <span className="text-muted">{text(next.subtitle)}</span>}
              </span>
              {next.image?.src && (
                <span className="zoom block overflow-hidden rounded-site max-md:hidden">
                  {/* The title says it all: the picture is decoration here. */}
                  <Picture image={{ ...next.image, alt: { en: "", am: "" } }} sizes="256px" className="aspect-[4/3] w-full" />
                </span>
              )}
            </a>
          </div>
        </nav>
      )}

      {/* Phones: the price and the main action stay one thumb away, in place of the call bar. */}
      {hasDetailBar(ctx, ordering) && (
        <div className="detail-bar sticky-actions">
          {item.price ? (
            <>
              <p className="flex min-w-0 flex-1 flex-col leading-tight" {...soldOutMark(soldOut)}>
                <span className="whitespace-nowrap font-heading text-lg font-bold">{formatPrice(item.price, lang)}</span>
                {item.priceNote && <span className="truncate text-xs text-muted">{text(item.priceNote)}</span>}
                <SoldOutLabel soldOut={soldOut} lang={lang} price={formatPrice(item.price, lang)} />
              </p>
              {action && !outside ? (
                <a href={href(action.href)} className="btn btn-primary detail-bar-action">
                  {text(action.label)}
                </a>
              ) : (
                <AddToOrder name={item.title} price={item.price} item={item.key} at={ctx.at} />
              )}
            </>
          ) : (
            action && (
              <a href={href(action.href)} className="btn btn-primary flex-1">
                {text(action.label)}
              </a>
            )
          )}
        </div>
      )}
    </article>
  );
}
