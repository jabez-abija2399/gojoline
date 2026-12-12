import { useEffect, type ReactNode } from "react";
import { Announcement } from "./components/Announcement";
import { DemoBanner } from "./components/DemoBanner";
import { OrderProvider } from "./components/Order";
import { startPointer } from "./components/pointer";
import { SiteProvider } from "./lib/context";
import type { BuiltPage } from "./lib/details";
import type { Lang, Site } from "./lib/types";
import { Footer } from "./sections/Footer";
import { Header } from "./sections/Header";
import { StickyActions, hasStickyActions } from "./sections/StickyActions";

/**
 * Everything around a page's own content: the style wrapper, the basket, the banner, the header,
 * `<main>`, the footer and the phone call bar. Shared by the content pages (App) and the order and
 * booking pages (UtilityApp), which hydrate from their own small script without the sections.
 */
export function Shell({ site, page, lang, overlay = false, framed = false, detailBar = false, children }: { site: Site; page: BuiltPage; lang: Lang; overlay?: boolean; framed?: boolean; detailBar?: boolean; children: ReactNode }) {
  // The avant style's cursor ring and leaning buttons. Other sites are built with an empty
  // stand-in for this script (scripts/only-used-styles.ts).
  const style = site.theme.style;
  useEffect(() => (style === "avant" || style === "folio" ? startPointer() : undefined), [style]);
  return (
    <SiteProvider site={site} page={page} lang={lang}>
      {/* The style wraps the page and the phone call bar alike. */}
      {/* The signature band is the home page's (signature.css). */}
      <div data-style={site.theme.style ?? "warm"} data-signature={page.path === "/" ? site.theme.signature : undefined} className="contents">
      <OrderProvider>
      {/* Room at the bottom on phones so the call bar never hides the footer's last line. */}
      <div className={`site-root relative flex min-h-screen flex-col ${detailBar ? "has-actions has-detail-bar max-md:pb-[5.75rem]" : hasStickyActions(site) ? "has-actions max-md:pb-[4.5rem]" : ""}`}>
        {/* How far down the page the visitor is (motion.css; only where the browser can do it without scripts). */}
        <div aria-hidden="true" className="scroll-progress" />
        <Announcement />
        <Header overlay={overlay && !import.meta.env.VITE_DEMO} framed={framed} />
        {/* After the header (its skip link stays first); only demo builds keep the banner. */}
        {import.meta.env.VITE_DEMO ? <DemoBanner /> : null}
        <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
          {children}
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
