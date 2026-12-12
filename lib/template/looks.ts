import { siteSchema, themeWarnings } from "@/templates/site/src/lib/schema";
import { presetSiteJson } from "./presets";

import { LOOK_IDS, LOOKS, type LookId } from "./look-ids";

export { LOOK_IDS, LOOKS, type LookId };

type Theme = { primary: string; accent: string; background: string; text: string; highlight?: string; font: string; radius: string; style?: string; signature?: string };

export function lookTheme(look: LookId): Theme {
  return (JSON.parse(presetSiteJson(LOOKS[look])) as { theme: Theme }).theme;
}

export type LookResult = { ok: true; siteJson: string; ownColours: boolean } | { ok: false; error: "invalid_site" };

/**
 * The site with a new look. With `keepColours`, the owner's four colours stay when they read well
 * with the new look (the same contrast checks the agent's sites pass); otherwise the look's own.
 */
export function applyLook(siteJson: string, look: LookId, keepColours: boolean): LookResult {
  let site: { theme?: Theme } & Record<string, unknown>;
  try {
    site = JSON.parse(siteJson);
  } catch {
    return { ok: false, error: "invalid_site" };
  }
  const base = lookTheme(look);
  let theme: Theme = { ...base };
  let ownColours = false;
  if (keepColours && site.theme) {
    const mine = { ...base, primary: site.theme.primary, accent: site.theme.accent, background: site.theme.background, text: site.theme.text };
    if (themeWarnings(mine).length === 0) {
      theme = mine;
      ownColours = true;
    }
  }
  // The site's signature detail is its own, not the look's: it stays.
  if (site.theme?.signature) theme = { ...theme, signature: site.theme.signature };
  const next = { ...site, theme };
  if (!siteSchema.safeParse(next).success) return { ok: false, error: "invalid_site" };
  return { ok: true, siteJson: `${JSON.stringify(next, null, 2)}\n`, ownColours };
}
