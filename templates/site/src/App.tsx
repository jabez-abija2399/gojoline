import { useEffect, type ComponentType } from "react";
import { Announcement } from "./components/Announcement";
import { OrderProvider, OrderTrackPage } from "./components/Order";
import { MyBookingPage } from "./components/Booking";
import { startPointer } from "./components/pointer";
import { HeadingLevel } from "./components/SectionTitle";
import { SiteProvider } from "./lib/context";
import type { Lang, Section, Site } from "./lib/types";
import { Footer } from "./sections/Footer";
import { Header } from "./sections/Header";
import { StickyActions, hasStickyActions } from "./sections/StickyActions";
import { sectionComponents, type SectionProps } from "./sections/components";
import { Detail } from "./sections/Detail";
import { hasDetailBar, type BuiltPage } from "./lib/details";
import { orderingOn } from "./lib/order";

function renderSection(section: Section, index: number, eager = false) {
  // Each type's component (sections/components.ts); the cast pairs a section with its own component.
  const Component = sectionComponents[section.type] as ComponentType<SectionProps<Section>>;
  return <Component key={index} section={section} first={index === 0} eager={eager} />;
}

export function App({ site, page, lang }: { site: Site; page: BuiltPage; lang: Lang }) {
  // A hero renders its own h1; otherwise the first section's heading becomes the h1.
  const top = page.sections[0];
  const firstIsHero = top?.type === "hero";
  // A full-screen photo hero carries the header on top of the photo.
  const overlay = top?.type === "hero" && top.variant === "immersive" && Boolean(top.image?.src);
  // The avant style's cursor ring and leaning buttons. Other sites are built with an empty
  // stand-in for this script (scripts/only-used-styles.ts).
  const style = site.theme.style;
  const detailBar = page.detail ? hasDetailBar(page.detail, orderingOn(site)) : false;
  useEffect(() => (style === "avant" || style === "folio" ? startPointer() : undefined), [style]);
  return (
    <SiteProvider site={site} page={page} lang={lang}>
      {/* The style wraps the page and the phone call bar alike. */}
      <div data-style={site.theme.style ?? "warm"} className="contents">
      <OrderProvider>
      {/* Room at the bottom on phones so the call bar never hides the footer's last line. */}
      <div className={`site-root relative flex min-h-screen flex-col ${detailBar ? "has-actions has-detail-bar max-md:pb-[5.75rem]" : hasStickyActions(site) ? "has-actions max-md:pb-[4.5rem]" : ""}`}>
        {/* How far down the page the visitor is (motion.css; only where the browser can do it without scripts). */}
        <div aria-hidden="true" className="scroll-progress" />
        <Announcement />
        <Header overlay={overlay && !site.announcement?.length} framed={top?.type === "hero" && top.variant === "immersive" && Boolean(top.frame)} />
        <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
          {page.detail && <Detail ctx={page.detail} />}
          {page.track && <OrderTrackPage />}
          {page.myBooking && <MyBookingPage />}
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
        </main>
        <Footer />
      </div>
        {/* A card page with its own price or booking keeps that at the bottom instead (Detail.tsx). */}
        {!detailBar && <StickyActions />}
      </OrderProvider>
      </div>
    </SiteProvider>
  );
}

/**
 * The page for a path in the browser: the site data the page carries already holds it, a card's
 * own page included (entry-server's pageData). Building pages from cards happens at build time.
 */
export function findPage(site: Site, path: string): BuiltPage | undefined {
  return site.pages.find((p) => p.path === path);
}
