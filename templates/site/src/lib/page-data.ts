import { allPages } from "./details";
import { payKinds } from "./pay-ways";
import type { Lang, Site } from "./types";

/*
 * What a published page carries for the browser to hydrate from (#site-data, written by
 * entry-server): the site with only this page's sections, in this page's language. Kept apart
 * from entry-server so tests can build it for any site.
 */

/**
 * The site with only this page's sections: other pages keep their path, title and menu label,
 * and the home page its opening hero (the header shows its main button on every page).
 */
export function pageDataOf(from: Site, path: string, lang?: Lang): Site {
  // A card's own page travels whole (with its card), since its source section isn't sent.
  const card = from.pages.some((p) => p.path === path) ? undefined : allPages(from).find((p) => p.path === path);
  const data: Site = {
    ...from,
    // "We accept ..." in the footer counts every page's pay accounts, which aren't sent.
    payKinds: payKinds(from),
    pages: [
      ...from.pages.map((p) => {
        if (p.path === path) return withSlugsOnly(p);
        const hero = p.path === "/" && p.sections[0]?.type === "hero" ? [p.sections[0]] : [];
        return { path: p.path, title: p.title, nav: p.nav, sections: hero };
      }),
      ...(card ? [card] : []),
    ],
  };
  return lang ? (onlyLanguage(data, lang) as Site) : data;
}

/** A list page needs only each card's slug to link to its page: the stories stay on their own pages. */
function withSlugsOnly(page: Site["pages"][number]): Site["pages"][number] {
  if (!page.sections.some((s) => s.type === "cards" && s.items.some((it) => it.detail))) return page;
  return {
    ...page,
    sections: page.sections.map((s) => (s.type === "cards" ? { ...s, items: s.items.map((it) => (it.detail ? { ...it, detail: { slug: it.detail.slug } } : it)) } : s)),
  };
}

/** Keeps one language of every text ({ en, am } → { am }): a page only shows its own language. */
function onlyLanguage(value: unknown, lang: Lang): unknown {
  if (Array.isArray(value)) return value.map((v) => onlyLanguage(v, lang));
  if (!value || typeof value !== "object") return value;
  const o = value as Record<string, unknown>;
  const keys = Object.keys(o);
  if (keys.length > 0 && keys.every((k) => k === "en" || k === "am") && keys.every((k) => typeof o[k] === "string")) {
    return o[lang] !== undefined ? { [lang]: o[lang] } : o;
  }
  // Kept whole, as the page draws them from English in every language: the business's address (the
  // map card searches for the English one) and a post's title (its link, lib/posts.ts postSlug).
  const whole = (k: string) => k === "languages" || k === "address" || (k === "title" && typeof o.date === "string");
  return Object.fromEntries(keys.map((k) => [k, whole(k) ? o[k] : onlyLanguage(o[k], lang)]));
}
