import { orderPageWords } from "../components/OrderTrack";
import { pageWords } from "./booking-page-text";
import { formatPrice } from "./i18n";
import { accountLabel, addisMomentText, bookingExpiryText, bookingNextText, orderNextText, orderSteps, paintBooking, paintOrder } from "./status-paint";
import type { Lang } from "./types";

/*
 * Locked. The order and booking pages' early scripts (written by scripts/prerender.mjs as
 * assets/<kind>-early-<hash>.js; sites' CSP allows no inline scripts): each asks for the order or
 * booking in the link while the page's own script is still loading (the secret goes in a header,
 * never the address), and when the answer comes writes its status into the page
 * (lib/status-paint.ts, whose functions' own source goes into the script), so the page's largest
 * text doesn't wait for its script. The answer is kept for the page's script (`d`), which starts
 * from it; the response itself is read from a copy, so the page's script can still read it.
 */

export interface EarlyInput {
  /** `<Data API>/api/public/sites/<id>/orders/` (or `/bookings/`). */
  api: string;
  siteKey: string;
  languages: readonly Lang[];
}

/** Once the answer has come: keep it (`d`) and run `paint(d, lang)` when the page is there. */
function whenAnswered(started: string, paint: string): string {
  return `${started}.r.then(function(r){return r&&r.ok?r.clone().json():null}).then(function(d){if(!d||d.number!==n)return;${started}.d=d;var go=function(){var l=document.documentElement.lang==="am"?"am":"en";try{(${paint})(d,l)}catch(e){}};document.readyState==="loading"?document.addEventListener("DOMContentLoaded",go):go()}).catch(function(){})`;
}

function request(global: string, number: string, header: string, input: EarlyInput, paint: string): string {
  return `(function(){try{var p=new URLSearchParams(location.hash.slice(1)),n=(p.get("n")||"").toUpperCase(),t=p.get("t")||"";if(/${number}/.test(n)&&/^[\\w-]{43}$/.test(t)){window.${global}={n:n,r:fetch(${JSON.stringify(input.api)}+n,{headers:{"X-Site-Key":${JSON.stringify(input.siteKey)},${JSON.stringify(header)}:t},cache:"no-store"}).catch(function(){return null})};${whenAnswered(`window.${global}`, paint)}}}catch(e){}})();\n`;
}

const only = <T>(languages: readonly Lang[], make: (l: Lang) => T) => Object.fromEntries(languages.map((l) => [l, make(l)]));

const ORDER_WORDS = ["order", "steps", "stepsNoPay", "progress", "pay", "payMany", "wait", "wait_confirm", "preparing", "preparingNoPay", "readyPickup", "readyDelivery", "done", "cancelled", "payTo", "holder", "kinds"] as const;

/** The order page's early script. */
export function orderEarlyCode(input: EarlyInput): string {
  const words = only(input.languages, (l) => Object.fromEntries(ORDER_WORDS.map((k) => [k, orderPageWords[l][k]])));
  const paint = `function(d,l){var W=${JSON.stringify(words)};(${paintOrder.toString()})(document,d,W[l],l,${orderSteps.toString()},${orderNextText.toString()},${formatPrice.toString()},${accountLabel.toString()})}`;
  return request("__gojoOrder", "^[A-Z]-\\d{4}$", "X-Order-Token", input, paint);
}

/** The booking page's early script; `business` is the site's name in each language. */
export function bookingEarlyCode(input: EarlyInput & { business: Partial<Record<Lang, string>> }): string {
  const words = only(input.languages, (l) => {
    const w = pageWords(l);
    return { booking: w.booking, expiry: w.expiry, status: w.status, next: w.next };
  });
  const paint = `function(d,l){var W=${JSON.stringify(words)},B=${JSON.stringify(input.business)};(${paintBooking.toString()})(document,d,W[l],l,B[l]||"",${bookingNextText.toString()},${bookingExpiryText.toString()},${addisMomentText.toString()})}`;
  return request("__gojoBooking", "^B-\\d{4,6}$", "X-Booking-Token", input, paint);
}
