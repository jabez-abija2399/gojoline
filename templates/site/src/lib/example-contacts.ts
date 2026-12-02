/**
 * Example Telegram names in the starter sites: someone real may own them, so the site never links
 * them (call bar, contact section, orders). Publishing refuses them (lib/publish/service.ts), so
 * this only matters for live demos and previews.
 */
export const EXAMPLE_TELEGRAM = /^@?(yourbusiness|yourchurch|bolebunahouse)$/i;

/** The Telegram name to link, or undefined for none or an example one. */
export const linkableTelegram = (name: string | undefined) => (name && !EXAMPLE_TELEGRAM.test(name) ? name.replace(/^@/, "") : undefined);
