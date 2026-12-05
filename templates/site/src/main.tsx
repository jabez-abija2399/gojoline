import { StrictMode, useEffect, useState } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { App, findPage } from "./App";
import { parsePath, uiText } from "./lib/i18n";
import { setSoldOut } from "./lib/availability";
import { countVisit, fetchLive, liveChange, mergeLive, reportSectionFailure, type LiveInfo } from "./lib/live";
import { publishMeta } from "./lib/meta";
import type { Text } from "./lib/types";
import { styleString, themeVariables } from "./lib/theme";
import type { Lang, Site } from "./lib/types";
import type { BuiltPage } from "./lib/details";
import { whenCustomReady } from "./lib/custom";
import { loadSections } from "./sections/components";
import { sectionTypesOf } from "./sections/files";
// Every site's styles (one list for this page script and the order and booking pages' own, src/utility.tsx).
import "./site-styles";

const container = document.getElementById("root")!;

/**
 * The owner's quick details at runtime. The pages were built with what was set at publish, so
 * usually nothing changes; new details re-render, and banner lines that arrived late slide in
 * over the page (no layout shift), and items marked sold out say so. The resting page is the host's job where it can (Cloudflare).
 */
function Live({ site, page, lang, baked }: { site: Site; page: BuiltPage; lang: Lang; baked: LiveInfo }) {
  const [shown, setShown] = useState(site);
  const [late, setLate] = useState<Text[]>([]);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    // The order page shows no business details or prices: it has its own request.
    // So does the booking page.
    if (page.track || page.myBooking) return;
    void fetchLive().then((live) => {
      if (!live) return;
      if (live.offline && !publishMeta.restAtHost) return setOffline(true);
      // Sold-out items: their labels and Add buttons change in place (no re-render of the page).
      setSoldOut(live.soldOut);
      const change = liveChange(baked, live);
      if (!change) return;
      // A baked banner line the owner has since removed goes (rare; the only change that moves things).
      const dropped = baked.announcement && change.keep.length !== baked.announcement.length;
      if (change.business || dropped) setShown(mergeLive(site, { business: change.business ?? site.business, ...(dropped ? { announcement: change.keep } : {}) }));
      setLate(change.late);
    });
  }, [site, page.track, page.myBooking, baked]);
  if (offline) {
    return (
      <main id="main" className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
        <h1 className="text-3xl font-semibold">{uiText("restingTitle", lang)}</h1>
        <p className="max-w-[40ch] text-muted">{uiText("restingBody", lang)}</p>
      </main>
    );
  }
  return (
    <>
      <App site={shown} page={page} lang={lang} />
      {late.length > 0 && (
        <div role="status" className="late-banner fixed inset-x-0 top-0 z-[60] flex items-center gap-2 bg-accent px-4 py-2 text-on-accent shadow-lg">
          <ul className="flex-1 text-center text-sm font-semibold">{late.map((l, i) => <li key={i}>{l[lang] ?? l.en ?? l.am}</li>)}</ul>
          <button type="button" onClick={() => setLate([])} className="inline-flex size-11 shrink-0 items-center justify-center rounded-full" aria-label={uiText("close", lang)}>
            <span aria-hidden="true" className="text-xl leading-none">×</span>
          </button>
        </div>
      )}
    </>
  );
}

function start(site: Site, prerendered: boolean, baked: LiveInfo, find: (site: Site, path: string) => BuiltPage | undefined = findPage) {
  const { lang, path } = parsePath(window.location.pathname, site);
  const page = find(site, path) ?? site.pages[0]!;
  const app = (
    <StrictMode>
      <Live site={site} page={page} lang={lang} baked={baked} />
    </StrictMode>
  );
  if (prerendered) {
    hydrateRoot(container, app);
  } else if (import.meta.env.DEV) {
    // Live preview (dev server only): render on the client and apply theme variables. Published
    // pages are always prerendered, so their script carries none of this (nor the theme code).
    document.documentElement.lang = lang;
    document.documentElement.setAttribute("style", styleString(themeVariables(site.theme, lang)));
    createRoot(container).render(app);
  }
}

const data = document.getElementById("site-data")?.textContent;
if (container.firstElementChild && data) {
  // Published page: its own content is in the page, so the script doesn't carry the whole site.
  // With the owner's details as they were at publish (`live`): never in the page script.
  const { live, ...site } = JSON.parse(data) as Site & { live?: LiveInfo };
  // This page's sections and special sections (their own small scripts, preloaded by the page)
  // first, so it renders what was prerendered. If a section's script can't load (after a second
  // try), the page stays as it was prerendered (as when the page script itself can't load: links
  // work, the section shows) instead of losing it, and Gojoline is told.
  const page = findPage(site, parsePath(window.location.pathname, site).path) ?? site.pages[0];
  const sections = loadSections(sectionTypesOf(page?.sections ?? []));
  whenCustomReady(site.pages, () => void sections.then((failed) => (failed.length ? reportSectionFailure(failed[0]!) : start(site, true, live ?? {}))));
  if (document.readyState === "complete") countVisit();
  else addEventListener("load", countVisit, { once: true });
} else if (import.meta.env.DEV) {
  // Live preview (the dev server only): the whole site. Published builds leave this chunk out,
  // since every published page is prerendered with its own content.
  // Cards' own pages are built from the whole site here, as the published build does.
  void Promise.all([import("./site"), import("./lib/details"), import("./lib/items")]).then(([{ site }, { findBuiltPage }, { withItemKeys }]) => {
    const full = withItemKeys(site);
    // The preview's site already has the baked details on it; nothing to compare against.
    whenCustomReady(full.pages, () => start(full, false, {}, findBuiltPage));
  });
  // Words still to be filled ("[your question]") are marked in the preview, never on a published site.
  void import("./lib/placeholder-marks").then((m) => m.markPlaceholders());
  // When a build has made the fast copy of this site, the preview moves to it (when the owner is idle).
  void import("./lib/preview-switch").then((m) => m.watchForCopy());
}
