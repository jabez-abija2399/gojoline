// What the site template's own build declares (templates/site/src/vite-env.d.ts), for app tests
// that render template code (lib/custom-section/runtime-guard.test.tsx).
interface ImportMetaEnv {
  readonly VITE_SITE_URL?: string;
  readonly VITE_SITE_ID?: string;
  readonly VITE_REPORT_URL?: string;
  readonly VITE_DATA_API_URL?: string;
  readonly VITE_SITE_KEY?: string;
  readonly VITE_SEO?: string;
  readonly VITE_DEMO?: string;
  readonly VITE_LIVE?: string;
  readonly VITE_REST_AT_HOST?: string;
}

declare module "virtual:gojo-custom" {
  export const customLoaders: Record<string, () => Promise<{ default: unknown }>>;
}
