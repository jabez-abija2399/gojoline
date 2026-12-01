/**
 * The script-light home page (docs/DECISIONS.md, 2026-12-01): the landing page's HTML is the
 * React page's own, without React's scripts; one small script (lib/landing/lite/client) adds the
 * behaviour. What that script needs to know beyond the HTML (the other businesses in the hero)
 * travels in one JSON island, rendered only for the script-light copy.
 */

/** Header the script-light renderer sends when it fetches the full page from this server. */
export const LITE_RENDER_HEADER = "x-gojo-lite-render";
/** The script, built from lib/landing/lite/client/home.ts by scripts/build-lite.mjs. */
export const LITE_SCRIPT_PATH = "/landing/home.js";
/** The JSON island's element id. */
export const LITE_DATA_ID = "landing-lite-data";

/** A picture's attributes as next/image writes them. */
export interface LitePic {
  src: string;
  srcSet?: string;
  sizes?: string;
  width: number;
  height: number;
}

/** One business in the hero's demo, with every text already filled in. */
export interface LiteSite {
  id: string;
  name: string;
  prompt: string;
  reply: string;
  /** The finished site's address, e.g. "bole-buna.gojoline.site". */
  address: string;
  /** The demo figure's label. */
  figure: string;
  /** Read to screen readers when the visitor picks it. */
  picked: string;
  /** Fetched a second before this business swaps in. */
  prefetch: string;
  sections: { d: LitePic; m: LitePic }[];
}

export interface LiteData {
  sites: LiteSite[];
}

/** JSON that is safe inside a <script> element. */
export const islandJson = (data: LiteData) => JSON.stringify(data).replace(/</g, "\\u003c");
