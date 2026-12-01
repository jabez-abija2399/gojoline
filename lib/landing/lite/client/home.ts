/**
 * The script-light home page's one script (docs/DECISIONS.md, 2026-12-01). The page's HTML is the
 * React page's own; this adds what React's code would: the header, the hero's demo and prompt,
 * the scroll-in motion, the features list, click counting and the service worker. Built into
 * public/landing/home.js by scripts/build-lite.mjs. Each part runs on its own, so one failing
 * leaves the others working (and every link and form works without any of them).
 */
import { countPostVisit, trackClicks } from "@/lib/analytics/click-beacon";
import { features } from "./features";
import { header } from "./header";
import { install } from "./install";
import { countUp, inView, marquee } from "./motion";
import { stage } from "./stage";

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  const register = () => navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  if (document.readyState === "complete") register();
  else addEventListener("load", register, { once: true });
}

for (const part of [countPostVisit, trackClicks, header, install, stage, inView, countUp, marquee, features, registerServiceWorker]) {
  try {
    part();
  } catch (err) {
    console.error(err);
  }
}
