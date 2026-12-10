import { Icon } from "../components/Icon";
import { uiText } from "../lib/i18n";
import { useSite } from "../lib/context";
import { mapsUrl } from "../lib/maps";
import type { Site } from "../lib/types";
import { linkableTelegram } from "../lib/example-contacts";

const digits = (v: string) => v.replace(/[^\d+]/g, "");

/** A number someone could really dial: at least 7 digits once everything else is removed. */
const dialable = (v: string | undefined) => (v && digits(v).replace(/\+/g, "").length >= 7 ? digits(v) : undefined);

/** Where the business is, for a map search ("Bole, Addis Ababa"): the English address first, as map apps read it. */
const place = (site: Site) => site.business.address?.en?.trim() || site.business.address?.am?.trim() || undefined;

/** True when the site has a phone, Telegram, WhatsApp or address to put in the bar. */
export function hasStickyActions(site: Site): boolean {
  const b = site.business;
  return Boolean(dialable(b.phone) || linkableTelegram(b.telegram) || dialable(b.whatsapp) || place(site));
}

/**
 * Phones only: a bar at the bottom with the fastest ways to reach the business: call, message
 * and directions (the address in the visitor's maps app). Most visitors of a local business site
 * want one of those; this keeps it one tap away. It steps aside while the visitor types in a
 * form (design.css), so it never sits over the field above the keyboard.
 */
export function StickyActions() {
  const { site, lang } = useSite();
  const b = site.business;
  if (!hasStickyActions(site)) return null;
  const phone = dialable(b.phone);
  const whatsapp = dialable(b.whatsapp);
  const telegram = linkableTelegram(b.telegram);
  const message = telegram
    ? { href: `https://t.me/${encodeURIComponent(telegram)}`, label: uiText("telegramShort", lang) }
    : whatsapp
      ? { href: `https://wa.me/${whatsapp.replace(/\+/g, "")}`, label: uiText("whatsapp", lang) }
      : null;
  const where = place(site);
  return (
    <nav aria-label={uiText("quickActions", lang)} className="sticky-actions">
      {phone && (
        <a href={`tel:${phone}`} className="btn btn-primary">
          <Icon name="phone" className="size-5" />
          {uiText("callShort", lang)}
        </a>
      )}
      {message && (
        <a href={message.href} className={`btn ${phone ? "btn-outline" : "btn-primary"}`}>
          {message.label}
        </a>
      )}
      {where && (
        <a href={mapsUrl(where)} rel="noopener" target="_blank" className={`btn ${phone || message ? "btn-outline" : "btn-primary"}`}>
          {uiText("directions", lang)}
        </a>
      )}
    </nav>
  );
}
