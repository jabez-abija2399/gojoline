/**
 * The script-light home page's one script (docs/DECISIONS.md, 2026-12-01). The page's HTML is the
 * React page's own; this adds what React's code would: the header, the hero's demo and prompt,
 * the scroll-in motion, the features list, click counting, error reporting and the service worker. Built into
 * public/landing/home.js by scripts/build-lite.mjs. Each part runs on its own, so one failing
 * leaves the others working (and every link and form works without any of them).
 */
import { countPostVisit, trackClicks } from "@/lib/analytics/click-beacon";
import { watchErrors } from "@/lib/observability/error-beacon";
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

// Errors reach Sentry through the server (half of page loads report; no Sentry SDK in this script).
const reportError = watchErrors("lite-home", 0.5);

function run(parts: (() => void)[]) {
  for (const part of parts) {
    try {
      part();
    } catch (err) {
      console.error(err);
      reportError(err);
    }
  }
}

// The first screen at once; the parts further down when the browser is next idle (they are
// out of reach until the visitor scrolls), so starting up stays one short task.
run([countPostVisit, trackClicks, header, install, stage]);
const later = () => run([inView, countUp, marquee, features, registerServiceWorker]);
if ("requestIdleCallback" in window) requestIdleCallback(later, { timeout: 1000 });
else setTimeout(later, 200);
