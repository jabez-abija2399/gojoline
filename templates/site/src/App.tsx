import type { ComponentType } from "react";
import { HeadingLevel } from "./components/SectionTitle";
import type { Lang, Section, Site } from "./lib/types";
import { sectionComponents, type SectionProps } from "./sections/components";
import { Detail } from "./sections/Detail";
import { hasDetailBar, type BuiltPage } from "./lib/details";
import { orderingOn } from "./lib/order";
import { Shell } from "./Shell";
import { UtilityApp } from "./UtilityApp";

function renderSection(section: Section, index: number, eager = false) {
  // Each type's component (sections/components.ts); the cast pairs a section with its own component.
  const Component = sectionComponents[section.type] as ComponentType<SectionProps<Section>>;
  return <Component key={index} section={section} first={index === 0} eager={eager} />;
}

export function App({ site, page, lang }: { site: Site; page: BuiltPage; lang: Lang }) {
  // The order and booking pages: no sections (published sites hydrate them from src/utility.tsx).
  if (page.track || page.myBooking) return <UtilityApp site={site} page={page} lang={lang} />;
  // A hero renders its own h1; otherwise the first section's heading becomes the h1.
  const top = page.sections[0];
  const firstIsHero = top?.type === "hero";
  // A full-screen photo hero carries the header on top of the photo.
  const overlay = top?.type === "hero" && top.variant === "immersive" && Boolean(top.image?.src);
  const detailBar = page.detail ? hasDetailBar(page.detail, orderingOn(site)) : false;
  return (
    <Shell site={site} page={page} lang={lang} overlay={overlay && !site.announcement?.length} framed={top?.type === "hero" && top.variant === "immersive" && Boolean(top.frame)} detailBar={detailBar}>
      {page.detail && <Detail ctx={page.detail} />}
      {page.sections.map((section, i) =>
        i === 0 && !firstIsHero ? (
          <HeadingLevel.Provider key={i} value={1}>
            {renderSection(section, i)}
          </HeadingLevel.Provider>
        ) : (
          // After a hero with no photo, the next section's picture is likely the largest thing on the first screen.
          renderSection(section, i, i === 1 && top?.type === "hero" && !top.image?.src)
        ),
      )}
    </Shell>
  );
}

/**
 * The page for a path in the browser: the site data the page carries already holds it, a card's
 * own page included (entry-server's pageData). Building pages from cards happens at build time.
 */
export function findPage(site: Site, path: string): BuiltPage | undefined {
  return site.pages.find((p) => p.path === path);
}
