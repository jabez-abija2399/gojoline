import { StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { parsePath } from "./lib/i18n";
import type { Site } from "./lib/types";
import { UtilityApp } from "./UtilityApp";
import "./site-styles";

/*
 * The published order and booking pages' own script (vite build --mode utility): the site's frame
 * and the page's live part, without the sections, the visit beacon or the runtime details, so these
 * pages load far less script on a slow phone. The pages are always prerendered (scripts/prerender.mjs).
 */
const container = document.getElementById("root")!;
const data = document.getElementById("site-data")?.textContent;
if (container.firstElementChild && data) {
  const site = JSON.parse(data) as Site;
  const { lang, path } = parsePath(window.location.pathname, site);
  const page = site.pages.find((p) => p.path === path) ?? site.pages.find((p) => (p as { track?: true; myBooking?: true }).track || (p as { myBooking?: true }).myBooking) ?? site.pages[0]!;
  hydrateRoot(
    container,
    <StrictMode>
      <UtilityApp site={site} page={page} lang={lang} />
    </StrictMode>,
  );
}
