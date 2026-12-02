// A starter template made safe to show as a live demo (scripts/template-demos.mjs): its example
// contacts (+251 911 000 000, the Telegram name "yourbusiness", hello@example.com) belong to
// nobody we know, so a demo visitor who tapped them could call or message a stranger. Demos keep
// the address and hours but carry no phone, WhatsApp or email, no call or chat buttons and none of
// those in the search-engine data. The Telegram name stays only where the basket needs one to be
// valid; the site never links an example Telegram name (src/lib/order-message.ts EXAMPLE_TELEGRAM).

export const EXAMPLE_PHONE_TEXT = /(\+251[\s-]?911[\s-]?000[\s-]?000|\b0?911[\s-]?000[\s-]?000\b)/;
const EXAMPLE_TELEGRAM = /^@?(yourbusiness|yourchurch|bolebunahouse)$/i;
const EXAMPLE_HREF = /^(tel:\+?(251)?0?911000000$|https:\/\/(t\.me|wa\.me)\/(yourbusiness|yourchurch|bolebunahouse|\+?251911000000)\b|mailto:[^@]+@example\.com$)/i;
const EXAMPLE_EMAIL = /@example\.com$/i;

/** Links a section can't do without (src/sections/registry.ts): replaced, not removed. */
const REQUIRED = { cta: "primaryAction", give: "action" };

const isLink = (v) => v && typeof v === "object" && typeof v.href === "string" && v.label && typeof v.label === "object";
const mentionsExample = (text) => Object.values(text ?? {}).some((v) => typeof v === "string" && EXAMPLE_PHONE_TEXT.test(v));

/** Where a replaced button leads: the first page with a form or the contact details, else home. */
function contactPath(site) {
  const page = site.pages.find((p) => p.sections.some((s) => s.type === "form" || s.type === "contact"));
  return page?.path ?? "/";
}

function clean(node, parent, site) {
  if (Array.isArray(node)) {
    for (const item of node) clean(item, node, site);
    return;
  }
  if (!node || typeof node !== "object") return;
  for (const [key, value] of Object.entries(node)) {
    if (isLink(value) && (EXAMPLE_HREF.test(value.href) || mentionsExample(value.label))) {
      if (REQUIRED[node.type] === key) node[key] = { label: { en: "Get in touch", am: "ያግኙን" }, href: contactPath(site) };
      else delete node[key];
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
  return site;
}
