import { isDemoSlug } from "@/lib/sites/slug";
import { DEMO_DAYS } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

/** When a demo published or extended now rests. */
export const demoUntilFrom = (now: Date) => new Date(now.getTime() + DEMO_DAYS * DAY_MS);

/** What the demo banner on the built site needs (VITE_DEMO): the business name and where "make it mine" leads. Empty for ordinary sites. */
export function demoEnv(slug: string, name: string, appUrl: string, locale: "en" | "am"): Record<string, string> {
  if (!isDemoSlug(slug)) return {};
  return { VITE_DEMO: JSON.stringify({ name: name.slice(0, 80), claimUrl: `${appUrl.replace(/\/$/, "")}/${locale}/claim/${encodeURIComponent(slug)}` }) };
}
