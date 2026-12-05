/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_SITE_URL?: string;
  readonly VITE_SITE_ID?: string;
  readonly VITE_REPORT_URL?: string;
  readonly VITE_DATA_API_URL?: string;
  readonly VITE_SITE_KEY?: string;
  /** JSON from the owner's Google and share preview: { title?, description?, image?, icon? }. */
  readonly VITE_SEO?: string;
  /** A free demo: {"name","claimUrl"} JSON (lib/demos/env.ts). */
  readonly VITE_DEMO?: string;
  /** JSON: the owner's business details and banner as they were at publish (baked into the pages). */
  readonly VITE_LIVE?: string;
  readonly VITE_REST_AT_HOST?: string;
  /** JSON: the reviews the owner approved, as Gojoline baked them at publish (lib/reviews.ts). */
  readonly VITE_REVIEWS?: string;
}

/** The custom sections this site uses (scripts/custom-sections.ts). */
declare module "virtual:gojo-custom" {
  export const customLoaders: Record<string, () => Promise<{ default: unknown }>>;
}
