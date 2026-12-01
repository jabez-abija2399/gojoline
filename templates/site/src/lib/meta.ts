/**
 * Values Gojoline sets at publish time through build environment variables.
 * Locked: the agent can't change these.
 */
// Each value is read by name (never the whole `import.meta.env`), so the build inlines only these.
// The reviews and business details baked for the prerender (VITE_REVIEWS, VITE_LIVE) are read only
// by src/site.ts and src/entry-server.tsx; the browser gets the details from the page's #site-data.

export const publishMeta = {
  url: (import.meta.env.VITE_SITE_URL as string | undefined)?.replace(/\/$/, "") || undefined,
  siteId: (import.meta.env.VITE_SITE_ID as string | undefined) || undefined,
  // Relative fallback (template demos are served from Gojoline itself); publish always sets the full URL.
  reportUrl: (import.meta.env.VITE_REPORT_URL as string | undefined) || "/report",
  dataApiUrl: (import.meta.env.VITE_DATA_API_URL as string | undefined) || undefined,
  siteKey: (import.meta.env.VITE_SITE_KEY as string | undefined) || undefined,
  /** The host answers with its own resting page when the owner takes the site offline (Cloudflare). */
  restAtHost: import.meta.env.VITE_REST_AT_HOST === "1",
};

/** The owner's Google and share preview (dashboard → Settings), set at publish time. */
export interface SeoMeta {
  title?: { en?: string; am?: string };
  description?: { en?: string; am?: string };
  /** "/images/<name>" (one of the site's own photos). */
  image?: string;
  icon?: string;
}

export function seoMeta(raw: string | undefined = import.meta.env.VITE_SEO as string | undefined): SeoMeta {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as SeoMeta;
    const photo = (p?: string) => (typeof p === "string" && /^\/images\/[\w.-]+$/.test(p) ? p : undefined);
    return { title: v.title, description: v.description, image: photo(v.image), icon: photo(v.icon) };
  } catch {
    return {};
  }
}
