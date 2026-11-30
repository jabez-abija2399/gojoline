import { useEffect } from "react";
import { Announcement } from "./components/Announcement";
import { OrderProvider } from "./components/Order";
import { startPointer } from "./components/pointer";
import { HeadingLevel } from "./components/SectionTitle";
import { SiteProvider } from "./lib/context";
import type { Lang, Section, Site } from "./lib/types";
import { About } from "./sections/About";
import { Cards } from "./sections/Cards";
import { Contact } from "./sections/Contact";
import { Cta } from "./sections/Cta";
import { Faq } from "./sections/Faq";
import { Footer } from "./sections/Footer";
import { Form } from "./sections/Form";
import { Gallery } from "./sections/Gallery";
import { Header } from "./sections/Header";
import { Hero } from "./sections/Hero";
import { Quote } from "./sections/Quote";
import { Schedule } from "./sections/Schedule";
import { Stats } from "./sections/Stats";
import { Steps } from "./sections/Steps";
import { Give } from "./sections/Give";
import { Marquee } from "./sections/Marquee";
import { Tabs } from "./sections/Tabs";
import { MapEmbed } from "./sections/MapEmbed";
import { Menu } from "./sections/Menu";
import { Services } from "./sections/Services";
import { StickyActions, hasStickyActions } from "./sections/StickyActions";
import { Testimonials } from "./sections/Testimonials";
import { Timeline } from "./sections/Timeline";
import { Posts } from "./sections/Posts";
import { Pay } from "./sections/Pay";
import { Detail } from "./sections/Detail";
import { hasDetailBar, type BuiltPage } from "./lib/details";
import { orderingOn } from "./lib/order";

function renderSection(section: Section, index: number, eager = false) {
  switch (section.type) {
    case "hero":
      return <Hero key={index} section={section} first={index === 0} />;
    case "about":
      return <About key={index} section={section} eager={eager} />;
    case "menu":
      return <Menu key={index} section={section} />;
    case "services":
      return <Services key={index} section={section} />;
    case "gallery":
      return <Gallery key={index} section={section} />;
    case "contact":
      return <Contact key={index} section={section} />;
    case "map":
      return <MapEmbed key={index} section={section} />;
    case "testimonials":
      return <Testimonials key={index} section={section} />;
    case "pay":
      return <Pay key={index} section={section} />;
    case "posts":
      return <Posts key={index} section={section} />;
    case "timeline":
      return <Timeline key={index} section={section} />;
    case "faq":
      return <Faq key={index} section={section} />;
    case "cta":
      return <Cta key={index} section={section} />;
    case "form":
      return <Form key={index} section={section} />;
    case "cards":
      return <Cards key={index} section={section} />;
    case "stats":
      return <Stats key={index} section={section} />;
    case "steps":
      return <Steps key={index} section={section} />;
    case "schedule":
      return <Schedule key={index} section={section} />;
    case "quote":
      return <Quote key={index} section={section} />;
    case "marquee":
      return <Marquee key={index} section={section} />;
    case "tabs":
      return <Tabs key={index} section={section} />;
    case "give":
      return <Give key={index} section={section} />;
  }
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
