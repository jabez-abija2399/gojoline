import { TRACK_PATH, trackPage } from "./order";
import { BOOKING_PATH, bookingPage } from "./booking";
import type { CardItem, Lang, Page, Site, Text } from "./types";

/** Where a card's own page sits and what surrounds it: built from site.json, never written by hand. */
export interface DetailContext {
  item: CardItem;
  /** "<section>.<index>": the card's place, so its basket line is the same on both pages. */
  at: string;
  parent: { path: string; title: Text; anchor: string; heading: Text };
  /** The next card in the same section that has a page (wraps round); absent when it's the only one. */
  next?: Neighbour;
  /** The one before (wraps round); absent with fewer than three, where it would equal the next. */
  prev?: Neighbour;
}

type Neighbour = { path: string; title: Text; subtitle?: Text; image?: CardItem["image"] };

/** A page as the site renders it: the owner's pages, one per card with a detail, the order page of an ordering site and the booking page of a booking site. */
export type BuiltPage = Page & { detail?: DetailContext; track?: true; myBooking?: true };

/** The address of a card's page: the card's page, then its slug ("/work/addis-rebrand"; "/garden-suite" from home). */
export function detailPath(pagePath: string, slug: string): string {
  return pagePath === "/" ? `/${slug}` : `${pagePath}/${slug}`;
}

const built = new WeakMap<Site, BuiltPage[]>();

/** One page for every card that has a detail, in the order they appear (worked out once per site). */
export function detailPages(site: Site): BuiltPage[] {
  const known = built.get(site);
  if (known) return known;
  const pages = buildDetailPages(site);
  built.set(site, pages);
  return pages;
}

function buildDetailPages(site: Site): BuiltPage[] {
  const out: BuiltPage[] = [];
  for (const page of site.pages) {
    for (const section of page.sections) {
      if (section.type !== "cards" || section.layout === "pricing") continue;
      const anchor = section.id ?? "cards";
      const withPages = section.items.map((item, index) => ({ item, index })).filter((x) => x.item.detail);
      withPages.forEach(({ item, index }, k) => {
        const following = withPages.length > 1 ? withPages[(k + 1) % withPages.length]! : undefined;
        const before = withPages.length > 2 ? withPages[(k - 1 + withPages.length) % withPages.length]! : undefined;
        const neighbour = (x: { item: CardItem }): Neighbour => ({ path: detailPath(page.path, x.item.detail!.slug), title: x.item.title, subtitle: x.item.subtitle, image: x.item.image });
        const path = detailPath(page.path, item.detail!.slug);
        out.push({
          path,
          title: item.title,
          description: item.detail!.intro ?? item.description,
          sections: [],
          detail: {
            item,
            at: `${anchor}.${index}`,
            parent: { path: page.path, title: page.title, anchor, heading: section.heading },
            next: following ? neighbour(following) : undefined,
            prev: before ? neighbour(before) : undefined,
          },
        });
      });
    }
  }
  return out;
}

/** The owner's pages, the cards' pages, the order tracking page and the booking page. */
export function allPages(site: Site): BuiltPage[] {
  const track = trackPage(site);
  const booking = bookingPage(site);
  return [...site.pages, ...detailPages(site), ...(track ? [track] : []), ...(booking ? [booking] : [])];
}

/**
 * The page for a path: the owner's own pages first, then the cards' pages. In the browser the
 * site data already carries the one card page being shown (entry-server's pageData).
 */
export function findBuiltPage(site: Site, path: string): BuiltPage | undefined {
  return (
    site.pages.find((p) => p.path === path) ??
    detailPages(site).find((p) => p.path === path) ??
    (path === TRACK_PATH ? (trackPage(site) ?? undefined) : path === BOOKING_PATH ? (bookingPage(site) ?? undefined) : undefined)
  );
}

/** "See details" on a card that has a page (the page's own words live in Detail.tsx). */
export const DETAIL_MORE: Record<Lang, string> = { en: "See details", am: "ዝርዝሩን ይመልከቱ" };

/** A name for the photo's shared move from the card to its page (view transitions); unique per slug. */
export const photoTransition = (slug: string) => `detail-${slug}`;

/** The card's own spot in its list ("Back to Work" returns there). */
export const cardAnchor = (slug: string) => `card-${slug}`;

/**
 * Phones: a card page with something to tap (its own action, or Add to order when the site takes
 * orders) keeps it at the bottom of the screen, in place of the call bar. A price alone, or a link to
 * another website, leaves the call bar where it is.
 */
export function hasDetailBar(ctx: DetailContext, ordering: boolean): boolean {
  const action = ctx.item.detail?.link ?? ctx.item.action;
  return Boolean(ctx.item.price && ordering) || Boolean(action && !/^https?:/.test(action.href));
}
