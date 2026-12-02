import { contrast, readableOn, tint } from "./color";
import type { Lang, Theme } from "./types";

const fonts: Record<Theme["font"], { heading: string; body: string; amHeading?: string }> = {
  // Headings use one small bundled font (public/fonts); body text stays on system fonts, so
  // there is little to download on slow networks. Ge'ez uses "Gojo Geez": the site's own subset of
  // Noto Sans Ethiopic, whose rules each published page carries (scripts/ethiopic-font.mjs; design.css
  // for the live preview). A name only Gojoline defines, so no other rule for the font (an owner's
  // styles.css keeps one for "Noto Sans Ethiopic") can make the page fetch the whole cut too.
  modern: {
    heading: '"Outfit", "Outfit Fallback", system-ui, "Segoe UI", Roboto, "Gojo Geez", sans-serif',
    body: 'system-ui, "Segoe UI", Roboto, "Gojo Geez", sans-serif',
  },
  classic: {
    heading: '"Fraunces", "Fraunces Fallback", Georgia, "Times New Roman", "Gojo Geez", serif',
    body: 'system-ui, "Segoe UI", Roboto, "Gojo Geez", sans-serif',
  },
  friendly: {
    heading: '"Nunito", "Nunito Fallback", ui-rounded, "SF Pro Rounded", system-ui, "Gojo Geez", sans-serif',
    body: 'system-ui, "Segoe UI", Roboto, "Gojo Geez", sans-serif',
  },
  elegant: {
    heading: '"Cormorant Garamond", "Cormorant Garamond Fallback", "Iowan Old Style", Georgia, "Times New Roman", "Gojo Geez", serif',
    body: 'system-ui, "Segoe UI", Roboto, "Gojo Geez", sans-serif',
  },
  grotesk: {
    heading: '"Bricolage Grotesque", "Bricolage Grotesque Fallback", system-ui, "Segoe UI", Roboto, "Gojo Geez", sans-serif',
    body: 'system-ui, "Segoe UI", Roboto, "Gojo Geez", sans-serif',
  },
  // Tall, narrow and heavy. Amharic headings get a narrow cut of Noto Sans Ethiopic (one small
  // file, headings only) so both languages share the look; Ge'ez is never upper-cased.
  condensed: {
    heading: '"Archivo", "Arial Narrow", system-ui, "Gojo Geez", sans-serif',
    body: 'system-ui, "Segoe UI", Roboto, "Gojo Geez", sans-serif',
    // Until the narrow cut arrives, the already-loaded Ge'ez font scaled to the same width stands
    // in, so the heading keeps its line breaks and nothing moves when it swaps.
    amHeading: '"Noto Sans Ethiopic Narrow", "Noto Sans Ethiopic Narrow Fallback", "Gojo Geez", system-ui, sans-serif',
  },
  editorial: {
    heading: '"Newsreader", "Newsreader Fallback", "Iowan Old Style", Georgia, "Times New Roman", "Gojo Geez", serif',
    body: 'system-ui, "Segoe UI", Roboto, "Gojo Geez", sans-serif',
  },
};

const radii: Record<Theme["radius"], string> = { none: "0", small: "6px", medium: "12px", large: "20px" };

/** CSS variables for <html style="...">, derived from the theme with safe text colours. */
export function themeVariables(theme: Theme, lang: Lang): Record<string, string> {
  const amharicFirst = lang === "am" ? '"Gojo Geez", ' : "";
  const muted = contrast(theme.text, theme.background) >= 7 ? mixToward(theme.text, theme.background) : theme.text;
  return {
    "--site-primary": theme.primary,
    "--site-on-primary": readableOn(theme.primary),
    "--site-primary-soft": tint(theme.primary, 0.88),
    "--site-accent": theme.accent,
    "--site-on-accent": readableOn(theme.accent),
    "--site-highlight": theme.highlight ?? tint(theme.primary, 0.75),
    "--site-on-highlight": readableOn(theme.highlight ?? tint(theme.primary, 0.75)),
    "--site-background": theme.background,
    "--site-surface": "#ffffff",
    "--site-text": theme.text,
    "--site-muted": muted,
    "--site-line": tint(theme.text, 0.85),
    "--site-focus": focusColor(theme),
    "--site-radius": radii[theme.radius],
    // Amharic pages skip the Latin display font: a heading's spaces alone would make the
    // browser download it, and its arrival would shift the page.
    "--site-font-heading": lang === "am" ? (fonts[theme.font].amHeading ?? amharicFirst + fonts[theme.font].body) : fonts[theme.font].heading,
    "--site-font-body": amharicFirst + fonts[theme.font].body,
  };
}

/** The focus ring must stand out on the page (3:1): accent if it can, else primary, else text. */
export function focusColor(theme: Theme): string {
  for (const c of [theme.accent, theme.primary]) if (contrast(c, theme.background) >= 3) return c;
  return theme.text;
}

/** Softens body text for secondary copy while keeping at least ~4.5:1 on the background. */
function mixToward(text: string, bg: string): string {
  for (const amount of [0.3, 0.2, 0.1]) {
    const candidate = tint(text, amount);
    if (contrast(candidate, bg) >= 4.6) return candidate;
  }
  return text;
}

/** The bundled heading font file for a theme (for a preload on Latin-script pages). */
export const headingFontFile: Record<Theme["font"], string> = { modern: "outfit-latin.woff2", classic: "fraunces-latin.woff2", friendly: "nunito-latin.woff2", elegant: "cormorant-latin.woff2", grotesk: "bricolage-latin.woff2", condensed: "archivo-latin.woff2", editorial: "newsreader-latin.woff2" };

export function styleString(vars: Record<string, string>): string {
  return Object.entries(vars)
    .map(([k, v]) => `${k}:${v.replace(/[;<>]/g, "")}`)
    .join(";");
}
