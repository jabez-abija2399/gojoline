import { useState } from "react";
import { Picture } from "../components/Picture";
import { Lightbox } from "../components/Lightbox";
import { AddToOrder } from "../components/Order";
import { useSite } from "../lib/context";
import { photoTransition, type DetailContext } from "../lib/details";
import { formatPrice } from "../lib/i18n";
import type { Image, Lang } from "../lib/types";

/** Only sites with card pages load these words. */
const WORDS: Record<Lang, { back: string; next: string; photos: string; facts: string }> = {
  en: { back: "Back to {name}", next: "Next", photos: "Photos", facts: "At a glance" },
  am: { back: "ወደ {name} ይመለሱ", next: "ቀጣይ", photos: "ፎቶዎች", facts: "በአጭሩ" },
};

/**
 * A card's own page: a case study, a room, a product. Back to the list first, then the title with
 * its facts and main action, the photo (it grows out of the card the visitor tapped), the story,
 * the photos, and the next one, so visitors keep browsing.
 */
export function Detail({ ctx }: { ctx: DetailContext }) {
  const { text, href, lang } = useSite();
  const { item, parent, next } = ctx;
  const detail = item.detail!;
  const words = WORDS[lang];
  const intro = detail.intro ?? item.description;
  const action = detail.link ?? item.action;
  const facts = detail.facts ?? [];
  const photos: Image[] = [...(item.photos ?? []), ...(detail.photos ?? [])].filter((p) => p.src);
  const [open, setOpen] = useState<number | null>(null);
  const threes = photos.length >= 3 && photos.length % 3 === 0;
  const wideFirst = photos.length % 2 === 1 && photos.length > 1;
  const backName = text(parent.title) || text(parent.heading);
  return (
    <article className="detail-page">
      <div className="container-site flex flex-col gap-8 pt-6 md:gap-10 md:pt-10">
        <a href={`${href(parent.path)}#${parent.anchor}`} className="detail-back w-fit">
          <span aria-hidden="true">←</span> {words.back.replace("{name}", backName)}
        </a>
        <header className="grid gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-end lg:gap-16">
          <div className="enter flex flex-col gap-4">
            {item.subtitle && <p className="eyebrow">{text(item.subtitle)}</p>}
            <h1 className="detail-title font-heading">{text(item.title)}</h1>
            {intro && <p className="max-w-[60ch] whitespace-pre-line text-lg text-muted md:text-xl">{text(intro)}</p>}
            {item.meta && item.meta.length > 0 && (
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
                  <p className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-heading text-3xl font-bold">{formatPrice(item.price, lang)}</span>
                    {item.priceNote && <span className="small-label">{text(item.priceNote)}</span>}
                  </p>
                )}
                {item.price && <AddToOrder name={item.title} price={item.price} at={ctx.at} />}
                {action && (
                  <a href={href(action.href)} className="btn btn-primary">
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
        <div className="container-site mt-8 md:mt-12">
          {/* The same name as the card's photo: the browser moves it from the list into place. */}
          <div className="overflow-hidden rounded-site" style={{ viewTransitionName: photoTransition(detail.slug) }}>
            <Picture image={item.image} priority sizes="(min-width: 1280px) 1216px, (min-width: 768px) 100vw, 260px" className="aspect-[4/3] w-full md:aspect-[16/8]" />
          </div>
        </div>
      )}

      {detail.blocks && detail.blocks.length > 0 && (
        <div className="container-site flex flex-col gap-14 py-14 md:gap-20 md:py-20">
          {detail.blocks.map((b, i) => (
            <section key={i} className="reveal grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-12">
              {b.heading ? <h2 className="font-heading text-2xl leading-tight md:text-3xl">{text(b.heading)}</h2> : <span aria-hidden="true" />}
              <div className="flex flex-col gap-6">
                <p className="max-w-[65ch] whitespace-pre-line text-lg leading-relaxed">{text(b.body)}</p>
                {b.image?.src && <Picture image={b.image} sizes="(min-width: 768px) 66vw, 100vw" className="wipe aspect-[3/2] w-full rounded-site" />}
              </div>
            </section>
          ))}
        </div>
      )}

      {photos.length > 0 && (
        <section aria-labelledby="detail-photos" className="container-site flex flex-col gap-6 pb-14 md:pb-20">
          <h2 id="detail-photos" className="font-heading text-2xl md:text-3xl">
            {words.photos}
          </h2>
          {/* Rows always fill: three across when the count allows, else two, the first one wide when the count is odd. */}
          <ul className={`grid grid-cols-2 gap-3 md:gap-4 ${threes ? "md:grid-cols-3" : ""}`}>
            {photos.map((p, i) => (
              <li key={i} className={wideFirst && i === 0 ? `col-span-2 ${threes ? "md:col-span-1" : ""}` : ""}>
                <button type="button" onClick={() => setOpen(i)} className="zoom block size-full overflow-hidden rounded-site" aria-label={`${text(p.alt)} (${i + 1}/${photos.length})`}>
                  <Picture image={p} sizes={wideFirst && i === 0 ? "(min-width: 768px) 66vw, 100vw" : threes ? "(min-width: 768px) 33vw, 50vw" : "50vw"} className={`size-full ${wideFirst && i === 0 ? `aspect-[16/9] ${threes ? "md:aspect-square" : ""}` : "aspect-square"}`} />
                </button>
              </li>
            ))}
          </ul>
          <Lightbox images={photos} index={open} onChange={setOpen} onClose={() => setOpen(null)} />
        </section>
      )}

      {next && (
        <nav aria-label={words.next} className="border-t border-line">
          <a href={href(next.path)} className="detail-next container-site group grid items-center gap-6 py-12 md:grid-cols-[minmax(0,1fr)_20rem] md:py-16">
            <span className="flex flex-col gap-2">
              <span className="small-label">{words.next} →</span>
              <span className="detail-next-title font-heading">{text(next.title)}</span>
              {next.subtitle && <span className="text-muted">{text(next.subtitle)}</span>}
            </span>
            {next.image?.src && (
              <span className="zoom block overflow-hidden rounded-site max-md:hidden">
                <Picture image={next.image} sizes="320px" className="aspect-[4/3] w-full" />
              </span>
            )}
          </a>
        </nav>
      )}
    </article>
  );
}
