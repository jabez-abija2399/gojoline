import { useState } from "react";
import { Picture } from "../components/Picture";
import { CardPhotos } from "../components/CardPhotos";
import { Rail } from "../components/Rail";
import { SectionHead } from "../components/SectionHead";
import { ItemTitle } from "../components/SectionTitle";
import { AddToOrder } from "../components/Order";
import { SoldOutLabel, soldOutMark, useSoldOut } from "../lib/availability";
import { formatPrice, uiText } from "../lib/i18n";
import { useSite } from "../lib/context";
import type { CardItem, CardsSection } from "../lib/types";
import { DETAIL_MORE, cardAnchor, detailPath, photoTransition } from "../lib/details";

/** Cards with pictures: rooms, properties, tours, products, people, projects. */
export function Cards({ section }: { section: CardsSection }) {
  const { site, text, href, lang, page } = useSite();
  const layout = section.layout ?? "grid";
  // avant lays featured work across the page and grid tiles up to 7 of 12 columns: fetch photos to match.
  const avant = site.theme.style === "avant";
  // estate: one wide (4 of 6 columns) and one narrow, then three across, repeating.
  const estate = site.theme.style === "estate";
  const voyage = site.theme.style === "voyage";
  const museum = site.theme.style === "museum";
  // The painting is shown at 80% of its wall (museum.css), on a 7/4/4/6 hang from 1024 px, the page 72rem at most.
  const museumSizes = (i: number) => {
    const [px, vw] = ([[490, 42], [265, 23], [265, 23], [415, 36]] as const)[i % 4]!;
    return `(min-width: 1152px) ${px}px, (min-width: 1024px) ${vw}vw, (min-width: 640px) 36vw, 160px`;
  };
  const estateSizes = (i: number) => (i % 5 === 0 ? "(min-width: 1280px) 720px, (min-width: 1024px) 62vw, (min-width: 640px) 92vw, 160px" : i % 5 === 1 ? "(min-width: 1024px) 34vw, (min-width: 640px) 50vw, 160px" : "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 160px");
  // monochrome shows the first of exactly three pieces large (7 of 12 columns).
  const bigFirst = site.theme.style === "monochrome" && section.items.length === 3;
  // Pills by badge ("For sale", "For rent", "Trek") when cards carry two or more kinds.
  const kinds = [...new Set(section.items.map((it) => (it.badge ? text(it.badge) : "")).filter(Boolean))];
  const filterable = section.filters !== false && kinds.length >= 2 && section.items.length >= 4 && layout !== "stack" && layout !== "index" && layout !== "pricing";
  const [kind, setKind] = useState<string | null>(null);
  const items = kind ? section.items.filter((it) => it.badge && text(it.badge) === kind) : section.items;
  const arch = section.imageShape === "arch" ? "arch" : "";
  const n = items.length;
  return (
    <section id={section.id ?? "cards"} className={`section ${layout === "scroll" ? "overflow-hidden" : ""} ${section.tone === "dark" ? "bg-accent text-on-accent on-dark" : ""}`}>
      <div className="container-site flex flex-col gap-8 md:gap-12">
        <SectionHead eyebrow={section.eyebrow} heading={section.heading} intro={section.intro} />
        {filterable && (
          <div role="group" aria-label={text(section.heading)} className="menu-tabs">
            {[null, ...kinds].map((k) => (
              <button key={k ?? "all"} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className="menu-tab">
                {k ?? uiText("all", lang)}
              </button>
            ))}
          </div>
        )}
        {layout === "index" ? (
          // Big titles in rows. On a computer the picture follows the mouse; on a phone it sits beside the title.
          <ul
            className="index-list dim-others"
            onPointerMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              e.currentTarget.style.setProperty("--x", `${Math.round(e.clientX - r.left)}px`);
              e.currentTarget.style.setProperty("--y", `${Math.round(e.clientY - r.top)}px`);
            }}
          >
            {items.map((item, i) => {
              const row = (
                <>
                  <span className="index-thumb" style={item.detail ? { viewTransitionName: photoTransition(item.detail.slug) } : undefined}>
                    <Picture image={item.image} sizes="120px" className="aspect-square size-full rounded-site" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1 md:flex-row md:items-baseline md:gap-6">
                    <span className="index-title">{text(item.title)}</span>
                    {item.subtitle && <span className="text-muted">{text(item.subtitle)}</span>}
                    {item.description && <span className="text-muted md:hidden">{text(item.description)}</span>}
                  </span>
                  {item.meta && item.meta.length > 0 && <span className="shrink-0 text-muted max-sm:hidden">{item.meta.map((m) => text(m)).join(" · ")}</span>}
                  {item.image?.src && (
                    <span aria-hidden="true" className="index-preview">
                      <Picture image={item.image} sizes="260px" className="aspect-[4/3] w-full rounded-site" />
                    </span>
                  )}
                </>
              );
              return (
                <li key={section.items.indexOf(item)} id={item.detail ? cardAnchor(item.detail.slug) : undefined} className="index-row reveal" style={{ "--i": 0 } as React.CSSProperties}>
                  {item.detail || item.action ? (
                    <a href={item.detail ? href(detailPath(page.path, item.detail.slug)) : href(item.action!.href)} className="index-inner">
                      {row}
                    </a>
                  ) : (
                    <div className="index-inner">{row}</div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : layout === "stack" ? (
          // Cards that pile up as the page scrolls: each one pins a little lower than the last.
          <ul className="stack flex flex-col gap-6">
            {items.map((item, i) => (
              <li key={section.items.indexOf(item)} id={item.detail ? cardAnchor(item.detail.slug) : undefined} style={{ "--i": i } as React.CSSProperties} className="stack-card card grid overflow-hidden md:grid-cols-[1.1fr_1fr]">
                <div className="relative">
                  <PhotoLink item={item} className="size-full">
                    <Picture image={item.image} sizes="(min-width: 768px) 50vw, 160px" className="aspect-[16/10] size-full md:aspect-auto md:min-h-[24rem]" />
                  </PhotoLink>
                  <Badge item={item} />
                </div>
                <div className="flex flex-col justify-center gap-3 p-6 md:p-10">
                  <Body at={`${section.id ?? "cards"}.${section.items.indexOf(item)}`} item={item} large quiet />
                </div>
              </li>
            ))}
          </ul>
        ) : layout === "feature" ? (
          <ul className="feature-list flex flex-col gap-12 md:gap-20">
            {items.map((item, i) => (
              <li key={section.items.indexOf(item)} id={item.detail ? cardAnchor(item.detail.slug) : undefined} className="feature-row reveal grid items-center gap-6 md:grid-cols-2 md:gap-14">
                <div className={`feature-photo zoom wipe relative rounded-site ${arch} ${i % 2 === 1 ? "md:order-last" : ""}`}>
                  <PhotoLink item={item}>
                    <Picture image={item.image} sizes={avant ? "(min-width: 768px) 92vw, 225px" : estate || voyage ? "(min-width: 1024px) 50vw, (min-width: 768px) 92vw, 160px" : "(min-width: 768px) 50vw, 160px"} className="aspect-[4/3] w-full rounded-site" />
                  </PhotoLink>
                  <Badge item={item} />
                </div>
                <div className="feature-text flex flex-col gap-3">
                  <Body at={`${section.id ?? "cards"}.${section.items.indexOf(item)}`} item={item} large />
                </div>
              </li>
            ))}
          </ul>
        ) : layout === "scroll" ? (
          <Rail label={text(section.heading)}>
            {items.map((item, i) => {
              const inner = (
                <>
                  <span className="absolute inset-0" style={item.detail ? { viewTransitionName: photoTransition(item.detail.slug) } : undefined}>
                    <Picture image={item.image} sizes="(min-width: 640px) 20rem, 160px" className="size-full" />
                  </span>
                  {item.image?.src && <span aria-hidden="true" className="card-shade absolute inset-0" />}
                  <Badge item={item} />
                  <span className={`absolute inset-x-0 bottom-0 flex flex-col gap-1 p-5 ${item.image?.src ? "text-white" : ""}`}>
                    <span className="font-heading text-2xl leading-tight font-bold">{text(item.title)}</span>
                    {item.subtitle && <span>{text(item.subtitle)}</span>}
                    <PriceLine item={item} />
                  </span>
                </>
              );
              const cls = `zoom relative isolate block h-[26rem] w-[72vw] flex-none snap-start overflow-hidden rounded-site sm:w-80 ${arch}`;
              return (
                <li key={section.items.indexOf(item)} id={item.detail ? cardAnchor(item.detail.slug) : undefined} className="flex-none">
                  {item.detail || item.action ? (
                    <a href={item.detail ? href(detailPath(page.path, item.detail.slug)) : href(item.action!.href)} className={cls}>
                      {inner}
                      <span className="sr-only">{item.detail ? DETAIL_MORE[lang] : text(item.action!.label)}</span>
                    </a>
                  ) : (
                    <div className={cls}>{inner}</div>
                  )}
                </li>
              );
            })}
          </Rail>
        ) : layout === "pricing" ? (
          // Plans side by side; the one with a badge ("Most chosen") stands out on the dark accent.
          <ul className={`grid items-stretch gap-5 ${n >= 3 ? "lg:grid-cols-3" : ""} ${n === 2 || n === 4 ? "md:grid-cols-2" : ""} ${n === 4 ? "xl:grid-cols-4" : ""}`}>
            {items.map((item, i) => {
              const featured = Boolean(item.badge);
              return (
                <li key={section.items.indexOf(item)} id={item.detail ? cardAnchor(item.detail.slug) : undefined} style={{ "--i": i } as React.CSSProperties} className={`tier card reveal flex flex-col gap-4 p-6 md:p-8 ${featured ? "tier-featured on-dark bg-accent text-on-accent" : ""}`}>
                  <div className="flex flex-col gap-1">
                    <ItemTitle className="text-2xl leading-tight">{text(item.title)}</ItemTitle>
                    {item.subtitle && <p className="text-muted">{text(item.subtitle)}</p>}
                  </div>
                  {/* After the name in reading order, shown above it. */}
                  {item.badge && <span className="tier-badge order-first">{text(item.badge)}</span>}
                  {item.price && (
                    <p className="flex flex-wrap items-baseline gap-x-2">
                      <span className="tier-price">{formatPrice(item.price, lang)}</span>
                      {item.priceNote && <span className="small-label">{text(item.priceNote)}</span>}
                    </p>
                  )}
                  {item.meta && item.meta.length > 0 && (
                    <ul className="flex flex-col gap-2 border-t border-current/15 pt-4">
                      {item.meta.map((m, k) => (
                        <li key={k} className="flex items-start gap-2.5">
                          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="mt-1 size-4 flex-none">
                            <path d="M20 6 9 17l-5-5" />
                          </svg>
                          <span>{text(m)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {item.description && <p className="text-muted">{text(item.description)}</p>}
                  {item.action && (
                    <a href={href(item.action.href)} className={`btn mt-auto ${featured ? "btn-primary" : "btn-outline"}`}>
                      {text(item.action.label)}
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        ) : layout === "people" ? (
          <ul className={`grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6 ${n >= 4 ? "md:grid-cols-4" : "md:grid-cols-3"}`}>
            {items.map((item, i) => (
              <li key={section.items.indexOf(item)} id={item.detail ? cardAnchor(item.detail.slug) : undefined} style={{ "--i": i % 4 } as React.CSSProperties} className="reveal flex flex-col gap-3">
                <div className={`zoom rounded-site ${arch}`}>
                  <PhotoLink item={item}>
                    <Picture image={item.image?.src ? item.image : { art: "portrait", alt: item.title }} sizes="(min-width: 768px) 25vw, 120px" className="aspect-[4/5] w-full rounded-site" />
                  </PhotoLink>
                </div>
                <div className="flex flex-col gap-0.5">
                  <ItemTitle className="text-lg leading-snug">{item.detail ? <a href={href(detailPath(page.path, item.detail.slug))} className="card-title-link">{text(item.title)}</a> : text(item.title)}</ItemTitle>
                  {item.subtitle && <p className="font-semibold">{text(item.subtitle)}</p>}
                  {item.description && <p className="text-muted">{text(item.description)}</p>}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <ul className={`card-grid dim-others grid gap-6 sm:grid-cols-2 ${n === 2 || n === 4 ? "lg:grid-cols-2" : "lg:grid-cols-3"}`}>
            {items.map((item, i) => (
              <li key={section.items.indexOf(item)} id={item.detail ? cardAnchor(item.detail.slug) : undefined} style={{ "--i": i % 3 } as React.CSSProperties} className="card pcard reveal lift flex flex-col overflow-hidden">
                <div className="zoom relative" style={item.detail && item.photos?.length ? { viewTransitionName: photoTransition(item.detail.slug) } : undefined}>
                  {item.photos && item.photos.length > 0 && item.image ? (
                    <CardPhotos title={text(item.title)} photos={[item.image, ...item.photos]} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 160px" />
                  ) : (
<PhotoLink item={item}>
                      <Picture image={item.image} sizes={estate ? estateSizes(i) : museum ? museumSizes(i) : voyage ? "(min-width: 640px) 50vw, 160px" : avant ? "(min-width: 768px) 55vw, 160px" : bigFirst && i === 0 ? "(min-width: 1024px) 58vw, (min-width: 640px) 50vw, 160px" : "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 160px"} className="aspect-[4/3] w-full" />
                    </PhotoLink>
                  )}
                  <Badge item={item} />
                </div>
                <div className="flex flex-1 flex-col gap-2.5 p-5">
                  <Body at={`${section.id ?? "cards"}.${section.items.indexOf(item)}`} item={item} />
                </div>
              </li>
            ))}
          </ul>
        )}
        {section.action && (
          <a href={href(section.action.href)} className="btn btn-outline w-fit self-center">
            {text(section.action.label)}
          </a>
        )}
      </div>
    </section>
  );
}

function Badge({ item }: { item: CardItem }) {
  const { text } = useSite();
  if (!item.badge) return null;
  return <span className="badge absolute start-3 top-3">{text(item.badge)}</span>;
}

/** The price and its note; "Sold out" is drawn in its place when the owner says so (no shift). */
function PriceLine({ item }: { item: CardItem }) {
  const { text, lang } = useSite();
  const soldOut = useSoldOut(item.key);
  if (!item.price) return null;
  return (
    <span className="flex flex-wrap items-baseline gap-x-2" {...soldOutMark(soldOut)}>
      <span className="font-heading text-xl font-bold">{formatPrice(item.price, lang)}</span>
      {item.priceNote && <span className="small-label">{text(item.priceNote)}</span>}
      <SoldOutLabel soldOut={soldOut} lang={lang} price={formatPrice(item.price, lang)} />
    </span>
  );
}

function Body({ item, at, large = false, quiet = false }: { item: CardItem; /** Where the card sits, for the basket: "<section>.<index>" */ at: string; large?: boolean; /** A link, not a filled button: for cards that repeat the page's main action. */ quiet?: boolean }) {
  const { text, href, site, lang } = useSite();
  const detail = useDetail(item);
  // A wall label (museum): the title first for screen readers moving by heading, the artist shown above it.
  const label = site.theme.style === "museum";
  const subtitle = item.subtitle && <p className="eyebrow">{text(item.subtitle)}</p>;
  return (
    <>
      {!label && subtitle}
      <ItemTitle className={large ? "font-heading text-3xl leading-tight md:text-4xl" : "text-xl leading-snug"}>{detail ? <a href={detail.href} className="card-title-link">{text(item.title)}</a> : text(item.title)}</ItemTitle>
      {label && subtitle}
      {item.meta && item.meta.length > 0 && (
        <ul className="meta flex flex-wrap gap-x-3 gap-y-1 text-muted">
          {item.meta.map((m, i) => (
            <li key={i} className="meta-item">
              {text(m)}
            </li>
          ))}
        </ul>
      )}
      {item.description && <p className={`whitespace-pre-line text-muted ${large ? "max-w-[52ch] text-lg" : ""}`}>{text(item.description)}</p>}
      {(item.price || item.action || detail) && (
        <div className={`flex flex-wrap items-center justify-between gap-3 ${large ? "mt-3" : "mt-auto border-t border-line pt-3"}`}>
          <PriceLine item={item} />
          {item.price && <AddToOrder name={item.title} price={item.price} item={item.key} at={at} />}
          {/* A card with its own page leads there; its main action waits on that page. */}
          {detail ? (
            <a href={detail.href} className={large && !quiet ? "btn btn-primary" : "arrow-link"}>
              {DETAIL_MORE[lang]}
              <span className="sr-only"> {text(item.title)}</span>
            </a>
          ) : item.action && (
            <a href={href(item.action.href)} className={large && !quiet ? "btn btn-primary" : "arrow-link"}>
              {text(item.action.label)}
            </a>
          )}
        </div>
      )}
    </>
  );
}

/** The card's own page, if it has one: its address and the name its photo moves under. */
function useDetail(item: CardItem): { href: string; photo: React.CSSProperties } | null {
  const { page, href } = useSite();
  if (!item.detail) return null;
  return { href: href(detailPath(page.path, item.detail.slug)), photo: { viewTransitionName: photoTransition(item.detail.slug) } };
}

/** The card's photo: a link to its page when it has one (a second way in, so hidden from screen readers). */
function PhotoLink({ item, children, className = "" }: { item: CardItem; children: React.ReactNode; className?: string }) {
  const d = useDetail(item);
  if (!d) return <>{children}</>;
  return (
    <a href={d.href} tabIndex={-1} aria-hidden="true" className={`block ${className}`} style={d.photo}>
      {children}
    </a>
  );
}
