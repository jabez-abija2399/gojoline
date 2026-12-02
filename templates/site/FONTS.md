# Fonts in public/fonts

All are open fonts under the SIL Open Font License 1.1 (https://openfontlicense.org), which allows bundling them in websites.

| File | Font | Used for |
| --- | --- | --- |
| `fraunces-latin.woff2` | Fraunces (weights 500 to 700, Latin) | Headings, `theme.font: "classic"` |
| `outfit-latin.woff2` | Outfit (weights 500 to 700, Latin) | Headings, `theme.font: "modern"` |
| `nunito-latin.woff2` | Nunito (weights 600 to 800, Latin) | Headings, `theme.font: "friendly"` |
| `cormorant-latin.woff2` | Cormorant Garamond (weights 500 to 700, Latin) | Headings, `theme.font: "elegant"` |
| `bricolage-latin.woff2` | Bricolage Grotesque (weights 600 to 800, Latin) | Headings, `theme.font: "grotesk"` |
| `archivo-latin.woff2` | Archivo (weights 700 to 900, widths 75% to 100%, Latin) | Headings, `theme.font: "condensed"` |
| `newsreader-latin.woff2` | Newsreader (weights 400 to 600, optical size 48, Latin) | Headings, `theme.font: "editorial"` |
| `noto-sans-ethiopic-core.woff2` | Noto Sans Ethiopic (core Ge'ez subset) | Amharic text: the source of each site's own subset (below) |
| `noto-sans-ethiopic-narrow.woff2` | Noto Sans Ethiopic, one narrow heavy cut (width 75%, weight 800, Ge'ez only) | Amharic headings of `condensed` sites only |

Published sites load a subset of the core Ge'ez cut: `scripts/prerender.mjs` makes one with only the Ge'ez letters the site's pages, scripts and styles use, plus Ethiopic punctuation, the numerals 1–10 and 20, and every letter of an Amharic date in the Gregorian, Ethiopian and Islamic calendars (`dateLetters`) (`scripts/ethiopic-font.mjs`, `subset-font` 2.9.0, BSD-3-Clause, HarfBuzz in WebAssembly), published as `fonts/noto-sans-ethiopic-<hash>.woff2` (about 29–33 KB instead of 80 KB; the narrow cut likewise on condensed sites). Every page names it in its own inline `@font-face` rules for the families "Gojo Ethiopic" (first, `optional`) and "Gojo Ethiopic Swap" (after the device's own Ge'ez fonts, `swap`, the same file) (lib/theme.ts) and only Amharic pages preload it. The subset's rule names exactly the letters it holds; a second rule names the whole cut (still published) for every other Ge'ez letter, so a letter added after the publish (banner, hours, a customer's words) loads the 80 KB file on that page only.

A browser downloads only the one heading font a site uses (on Amharic pages of a `condensed` site, the narrow Ge'ez cut instead). Body text uses the visitor's system font. The narrow Ge'ez cut is a separate 50 KB file because keeping the width axis in the main Ge'ez file would double it to 164 KB on every Amharic page.
