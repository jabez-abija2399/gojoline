"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, SlidersHorizontal, X } from "lucide-react";
import type { CatalogItem, TemplateFeature, TemplateStyle } from "@/lib/landing/catalog";
import { COMMON_TEMPLATES, isTemplateCategory, type TemplateCategory } from "@/lib/landing/template-categories";
import type { Locale } from "@/lib/i18n/config";
import { FinalStart } from "./final-start";
import { StartFromLink } from "./start-from-link";

export interface BrowserLabels {
  searchLabel: string;
  searchPlaceholder: string;
  results: string;
  oneResult: string;
  category: string;
  all: string;
  allTemplates: string;
  style: string;
  includes: string;
  filters: string;
  clear: string;
  none: string;
  /** "See {n} matching in all templates" */
  seeAll: string;
  seeAllOne: string;
  /** Heading of the first view: the twelve common trades. */
  common: string;
  /** "{n} of {total}" */
  shownOf: string;
  /** "Show all {n} templates" */
  showAll: string;
  /** "Good for: {list}" */
  goodFor: string;
  useThis: string;
  view: string;
  /** "{action}: {name}" */
  actionFor: string;
  ownTitle: string;
  ownText: string;
  /** The own-description box: its label, placeholder and button. */
  promptLabel: string;
  placeholder: string;
  /** Between the "good for" kinds of business (", " or "፣ "). */
  listSeparator: string;
  build: string;
  listLabel: string;
  categories: Record<TemplateCategory, string>;
  styles: Record<TemplateStyle, string>;
  features: Record<TemplateFeature, string>;
}

/**
 * The templates as a searchable gallery: a picture of each site's top, what kind of business it
 * is for and what it includes. Filters: one category (plain links with ?category=, so they work
 * before any script loads, and switch at once in the page when it has), any number of styles and
 * inclusions (a template shows when it matches one of the ticked styles and all the ticked inclusions).
 * Unfiltered, it opens on the twelve common trades with "Show all" (?all=1, a plain link too), and
 * ends with a box to describe a business none of them fits.
 */
export function TemplatesBrowser({ items, labels, about, goodFor, locale, signedIn, categories, styles, features, t }: {
  items: CatalogItem[];
  /** The kind of business each template is for ("Hotel or guest house"). */
  labels: Record<string, string>;
  /** One line on what each template has. */
  about: Record<string, string>;
  /** The first kinds of business each template suits ("Cafés and coffee houses", "Restaurants"). */
  goodFor: Record<string, string[]>;
  locale: Locale;
  signedIn: boolean;
  categories: TemplateCategory[];
  styles: TemplateStyle[];
  features: TemplateFeature[];
  t: BrowserLabels;
}) {
  const [query, setQuery] = useState("");
  // The category lives in the address (?category=), so links, Back and sharing all work.
  const params = useSearchParams();
  const param = params.get("category");
  const category = isTemplateCategory(param) ? param : null;
  const showAll = params.get("all") === "1";
  // "Show all" goes away with the first view: once the full list is in, the keyboard moves to its heading.
  const focusNew = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!showAll || !focusNew.current) return;
    focusNew.current = false;
    headingRef.current?.focus();
  }, [showAll]);
  const chips = useRef<HTMLUListElement>(null);
  // On phones the chips scroll sideways: keep the picked one in view.
  useEffect(() => {
    const on = chips.current?.querySelector<HTMLElement>("[aria-current=page]");
    const row = chips.current;
    if (on && row && row.scrollWidth > row.clientWidth) row.scrollTo({ left: on.offsetLeft - 16 });
  }, [category]);
  const [pickedStyles, setStyles] = useState<TemplateStyle[]>([]);
  const [pickedFeatures, setFeatures] = useState<TemplateFeature[]>([]);
  const [open, setOpen] = useState(false);
  const [styleOpen, setStyleOpen] = useState(false);

  // Everything matching the search and the other filters, in any category.
  const anyCategory = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => {
      if (pickedStyles.length && !pickedStyles.includes(it.style)) return false;
      if (pickedFeatures.some((f) => !it.features.includes(f))) return false;
      if (!q) return true;
      const hay = [labels[it.id], about[it.id], it.name, it.tagline, t.categories[it.category]].join(" ").toLowerCase();
      return q.split(/\s+/).every((w) => hay.includes(w));
    });
  }, [items, query, pickedStyles, pickedFeatures, labels, about, t]);
  const filtered = Boolean(category || pickedStyles.length || pickedFeatures.length || query.trim());
  // Nothing asked for yet: the common trades first, in their own order.
  const common = !filtered && !showAll;
  const shown = category
    ? anyCategory.filter((it) => it.category === category)
    : common
      ? COMMON_TEMPLATES.flatMap((id) => anyCategory.filter((it) => it.id === id))
      : anyCategory;

  const base = `/${locale}/templates`;
  const allHref = `${base}?all=1`;
  const clear = () => {
    setQuery("");
    setStyles([]);
    setFeatures([]);
    if (category || showAll) history.pushState(null, "", base);
  };
  /** With scripts, a category switches in place (the same address, no trip to the server). */
  const pick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    history.pushState(null, "", href);
  };
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const count = shown.length === 1 ? t.oneResult : t.results.replace("{n}", String(shown.length));
  const heading = category ? t.categories[category] : common ? t.common : t.allTemplates;
  const headingCount = common ? t.shownOf.replace("{n}", String(shown.length)).replace("{total}", String(items.length)) : String(shown.length);
  /** "Use this: Hotel or guest house": a card's action with the card's name, for screen readers and voice control. */
  const named = (action: string, id: string) => t.actionFor.replace("{action}", action).replace("{name}", labels[id] ?? id);
  const useHref = signedIn ? `/${locale}/build` : `/${locale}/sign-in?next=/${locale}/build`;

  const check = "size-5 shrink-0 rounded border-line accent-[var(--gojo-coral)]";
  const panel = (
    <div className="flex flex-col gap-6">
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-2 font-semibold">{t.includes}</legend>
        {features.map((f) => (
          <label key={f} className="flex min-h-11 cursor-pointer items-center gap-3 px-2 text-ink-muted hover:text-ink lg:min-h-10">
            <input type="checkbox" className={check} checked={pickedFeatures.includes(f)} onChange={() => setFeatures((l) => toggle(l, f))} />
            {t.features[f]}
          </label>
        ))}
      </fieldset>
      {/* Practical filters first; the dozen looks stay folded until wanted. */}
      <details open={styleOpen} onToggle={(e) => setStyleOpen(e.currentTarget.open)} className="group/style">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-semibold [&::-webkit-details-marker]:hidden">
          <span>
            {t.style}
            {pickedStyles.length > 0 && <span className="font-normal text-ink-muted"> ({pickedStyles.length})</span>}
          </span>
          <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open/style:rotate-180" />
        </summary>
        <fieldset className="mt-1 flex flex-col gap-1">
          <legend className="sr-only">{t.style}</legend>
          {styles.map((s) => (
            <label key={s} className="flex min-h-11 cursor-pointer items-center gap-3 px-2 text-ink-muted hover:text-ink lg:min-h-10">
              <input type="checkbox" className={check} checked={pickedStyles.includes(s)} onChange={() => setStyles((l) => toggle(l, s))} />
              {t.styles[s]}
            </label>
          ))}
        </fieldset>
      </details>
      {filtered && (
        <button type="button" onClick={clear} className="inline-flex min-h-11 w-fit items-center gap-2 rounded-full border border-line px-4 font-medium hover:border-faint">
          <X aria-hidden="true" className="size-4" />
          {t.clear}
        </button>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-10">
      <div className="relative mx-auto w-full max-w-2xl">
        <Search aria-hidden="true" className="pointer-events-none absolute start-5 top-1/2 size-5 -translate-y-1/2 text-ink-muted" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={t.searchLabel}
          placeholder={t.searchPlaceholder}
          className="min-h-14 w-full rounded-2xl border border-line bg-white ps-13 pe-5 text-lg shadow-sm outline-none placeholder:text-ink-muted focus-visible:border-ink"
        />
      </div>

      <div className="grid gap-8 lg:grid-cols-[13rem_1fr] lg:gap-12">
        <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
          <div className="flex items-center justify-between gap-4">
            <p aria-live="polite" className="font-semibold">
              {count}
            </p>
            <button type="button" aria-expanded={open} aria-controls="template-filters" onClick={() => setOpen((o) => !o)} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-white px-4 font-medium lg:hidden">
              <SlidersHorizontal aria-hidden="true" className="size-4" />
              {t.filters}
            </button>
          </div>
          <div id="template-filters" className={`${open ? "block" : "hidden"} rounded-2xl border border-line bg-white p-4 lg:block lg:border-0 lg:bg-transparent lg:p-0`}>
            {panel}
          </div>
        </aside>

        <section aria-labelledby="templates-heading" className="flex min-w-0 flex-col gap-6">
          <nav aria-label={t.category}>
            {/* Phones: one row that scrolls sideways; larger screens: the chips wrap. */}
            <ul ref={chips} className="relative -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
              {[null, ...categories].map((c) => {
                // "All" is all 32 (?all=1); the first view, the common twelve, marks no chip.
                const on = c === null ? showAll && !category : category === c;
                const href = c ? `${base}?category=${c}` : allHref;
                return (
                  <li key={c ?? "all"} className="shrink-0">
                    <a
                      href={href}
                      onClick={(e) => pick(e, href)}
                      aria-current={on ? "page" : undefined}
                      className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-full border px-4 text-sm font-medium transition lg:min-h-9 ${on ? "border-ink bg-ink text-paper" : "border-line bg-white text-ink hover:border-faint"}`}
                    >
                      {c ? t.categories[c] : t.all}
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>
          <h2 id="templates-heading" ref={headingRef} tabIndex={-1} className="scroll-mt-24 text-2xl font-semibold focus:outline-none">
            {heading} <span className="font-normal text-ink-muted">({headingCount})</span>
          </h2>
          {shown.length === 0 ? (
            <div className="flex flex-col items-start gap-4 rounded-2xl border border-dashed border-line p-8">
              <p className="text-ink-muted">{t.none}</p>
              {category && anyCategory.length > 0 && (
                <a href={base} onClick={(e) => pick(e, base)} className="inline-flex min-h-11 items-center font-medium text-link underline underline-offset-4">
                  {anyCategory.length === 1 ? t.seeAllOne : t.seeAll.replace("{n}", String(anyCategory.length))}
                </a>
              )}
              <button type="button" onClick={clear} className="inline-flex min-h-11 items-center rounded-full border border-line px-4 font-medium hover:border-faint">
                {t.clear}
              </button>
            </div>
          ) : (
            <ul aria-label={t.listLabel} className="grid gap-x-6 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
              {shown.map((it, i) => {
                const href = `/${locale}/templates/${it.id}`;
                const fits = goodFor[it.id] ?? [];
                return (
                  <li key={it.id} className="group flex flex-col gap-3">
                    {/* The picture repeats the name link for the pointer; keyboards and screen readers get the name once. */}
                    <Link href={href} tabIndex={-1} aria-hidden="true" className="relative block overflow-hidden rounded-xl border border-line bg-sunken shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
                      <Image src={it.card} alt="" width={640} height={400} unoptimized sizes="(min-width: 1280px) 33vw, (min-width: 640px) 50vw, 100vw" loading={i < 2 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : undefined} className="aspect-[16/10] h-auto w-full object-cover transition-transform duration-500 hover:scale-[1.03]" />
                      <span className="absolute start-2.5 bottom-2.5 rounded-md border border-line bg-white/95 px-2 py-0.5 text-sm font-medium text-ink">
                        {t.categories[it.category]} · {t.styles[it.style]}
                      </span>
                    </Link>
                    <div className="flex flex-col gap-1 px-1">
                      <h3 className="font-semibold">
                        <Link href={href} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline sm:min-h-0">
                          {labels[it.id]}
                        </Link>
                      </h3>
                      <p className="line-clamp-2 text-ink-muted">{about[it.id]}</p>
                      {/* The tag on the picture, for screen readers (the picture link is hidden from them). */}
                      <p className="sr-only">
                        {t.categories[it.category]} · {t.styles[it.style]}
                      </p>
                      {fits.length > 0 && <p className="text-sm text-ink-muted">{t.goodFor.replace("{list}", fits.join(t.listSeparator))}</p>}
                    </div>
                    <div className="mt-auto flex flex-wrap items-center gap-2 px-1">
                      <StartFromLink href={useHref} preset={it.id} label={named(t.useThis, it.id)} className="inline-flex min-h-11 items-center rounded-full border border-ink px-4 text-sm font-semibold transition hover:bg-ink hover:text-paper">
                        {t.useThis}
                      </StartFromLink>
                      <Link href={href} aria-label={named(t.view, it.id)} className="inline-flex min-h-11 items-center px-3 text-sm font-medium text-link underline-offset-4 hover:underline">
                        {t.view}
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {common && (
            <a
              href={allHref}
              onClick={(e) => {
                pick(e, allHref);
                if (e.defaultPrevented) focusNew.current = true;
              }}
              className="inline-flex min-h-12 w-fit items-center self-center rounded-full border border-line bg-white px-6 font-semibold transition hover:border-faint">
              {t.showAll.replace("{n}", String(items.length))}
            </a>
          )}
          {/* None fits: their own words, the same hand-off as the home page's box. */}
          <section aria-labelledby="own-title" className="mt-4 flex flex-col items-start gap-3 rounded-2xl border border-dashed border-line p-5 sm:p-8">
            <h2 id="own-title" className="text-xl font-semibold">
              {t.ownTitle}
            </h2>
            <p className="text-ink-muted">{t.ownText}</p>
            <FinalStart locale={locale} signedIn={signedIn} id="own-prompt" light t={{ label: t.promptLabel, placeholder: t.placeholder, build: t.build }} />
          </section>
        </section>
      </div>
    </div>
  );
}
