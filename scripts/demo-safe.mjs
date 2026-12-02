// A starter template made safe to show as a live demo (scripts/template-demos.mjs): its example
// contacts (+251 911 000 000, the Telegram name "yourbusiness", hello@example.com) belong to
// nobody we know, so a demo visitor who tapped them could call or message a stranger. Demos keep
// the address and hours but carry no phone, WhatsApp or email and none of those in the
// search-engine data; a button that would call or message them leads to the site's own order or
// contact form instead, and the contact section says what an owner's site shows there. The
// Telegram name stays only where the basket needs one to be valid; the site never links an
// example Telegram name (src/lib/example-contacts.ts).

export const EXAMPLE_PHONE_TEXT = /(\+251[\s-]?911[\s-]?000[\s-]?000|\b0?911[\s-]?000[\s-]?000\b)/;
const EXAMPLE_TELEGRAM = /^@?(yourbusiness|yourchurch|bolebunahouse)$/i;
const EXAMPLE_HREF = /^(tel:\+?(251)?0?911000000$|https:\/\/(t\.me|wa\.me)\/(yourbusiness|yourchurch|bolebunahouse|\+?251911000000)\b|mailto:[^@]+@example\.com$)/i;
const EXAMPLE_EMAIL = /@example\.com$/i;

/** What the demo's contact section adds to its intro (the buttons an owner's site shows there). */
export const CONTACT_NOTE = { en: "On your site: your phone, Telegram and email buttons appear here.", am: "በእርስዎ ድረ-ገጽ ላይ፦ የስልክዎ፣ የቴሌግራምዎና የኢሜይልዎ ቁልፎች እዚህ ይታያሉ።" };

const isLink = (v) => v && typeof v === "object" && typeof v.href === "string" && v.label && typeof v.label === "object";
const mentionsExample = (text) => Object.values(text ?? {}).some((v) => typeof v === "string" && EXAMPLE_PHONE_TEXT.test(v));

/**
 * Where a demo's call or chat button leads instead: the order form when the site takes orders that
 * way, else a form or contact section on a page of its own (one with both first), else the home
 * page's, else /#contact. The section's own id is the anchor.
 */
export function contactTarget(site) {
  const pages = site.pages.map((p) => ({ p, form: p.sections.find((x) => x.type === "form"), contact: p.sections.find((x) => x.type === "contact") }));
  const order = pages.flatMap(({ p }) => p.sections.filter((x) => x.type === "form" && x.kind === "order").map((x) => ({ p, x })))[0];
  if (order) return { href: `${order.p.path}#${order.x.id}`, order: true };
  const score = ({ p, form, contact }) => (form || contact ? (p.path !== "/" ? 2 : 0) + (form && contact ? 1 : 0) + 1 : 0);
  const best = pages.reduce((a, b) => (score(b) > score(a) ? b : a), pages[0]);
  if (!best || !score(best)) return { href: "/#contact", order: false };
  const target = best.form ?? best.contact;
  return { href: `${best.p.path}#${target.id ?? "contact"}`, order: false };
}

const ORDER_LABEL = { en: "Order here", am: "እዚህ ይዘዙ" };
const CONTACT_LABEL = { en: "Get in touch", am: "ያግኙን" };

function clean(node, parent, site) {
  if (Array.isArray(node)) {
    for (const item of node) clean(item, node, site);
    return;
  }
  if (!node || typeof node !== "object") return;
  for (const [key, value] of Object.entries(node)) {
    if (isLink(value) && (EXAMPLE_HREF.test(value.href) || mentionsExample(value.label))) {
      const target = contactTarget(site);
      node[key] = { label: target.order ? ORDER_LABEL : CONTACT_LABEL, href: target.href };
      continue;
    }
    clean(value, node, site);
  }
}

/** A copy of the site with every example contact taken out (the input is left as it was). */
export function demoSafe(input) {
  const site = structuredClone(input);
  const b = site.business ?? {};
  delete b.phone;
  delete b.whatsapp;
  if (b.email && EXAMPLE_EMAIL.test(b.email)) delete b.email;
  // The basket must have a chat to send orders to; the template never links this example name.
  if (b.telegram && EXAMPLE_TELEGRAM.test(b.telegram) && !site.ordering?.enabled) delete b.telegram;
  if (site.announcement) {
    site.announcement = site.announcement.filter((a) => !mentionsExample(a));
    if (!site.announcement.length) delete site.announcement;
  }
  clean(site.pages, null, site);
  for (const section of site.pages.flatMap((p) => p.sections)) {
    if (section.type !== "contact") continue;
    const intro = section.intro ?? {};
    section.intro = Object.fromEntries(site.languages.map((l) => [l, [intro[l], CONTACT_NOTE[l]].filter(Boolean).join(" ")]));
  }
  return site;
}
