# Gojoline today: design baseline for a redesign

Scope: what Gojoline's public pages, builder and generated customer sites look like today (2026-12-09), and the brand and quality rules any redesign must keep. Sources are repo files (paths relative to the repo root `\\wsl.localhost\ubuntu-24.04\home\yabets\gojoline`) and the live public pages at https://gojoline.afridea.et. Nothing was edited, signed into or submitted.

## Brand rules and the quality bar (constraints a redesign must keep)

### Takeaway
The brand is "Paper and Coral" (chosen 2026-11-15): warm off-white paper, near-black ink, one coral action colour (one coral button per screen, always ink text on it), lagoon green only for live/success. Type is Fraunces for public marketing headlines only, Outfit for headings in the app, Inter for UI/body, Noto Sans Ethiopic for Amharic. The QUALITY bar is strict and measurable: WCAG 2.2 AA with axe at zero serious issues, 360 px mobile-first, 44 px touch targets, 16 px body, Lighthouse mobile >= 90 (builder) / >= 95 (generated sites), builder first-load JS <= 200 KB gzip (already at 204.7 KB), generated sites <= 50 KB.

### Cited Findings
**Colours** — [brand/README.md](brand/README.md) lines 39-62, [brand/tokens.css](brand/tokens.css) lines 3-62
- Light: paper `#FBF9F6` (background), sunken `#F6F2EC` (inputs, hover), panel `#FFFFFF` (cards), line `#E9E4DC` (borders), ink `#121212` (text, dark buttons, dark sections), ink-muted `#5F5A53`, faint `#8A847B` (decorative only, "not for reading"), link `#C2370F` (accent text, links, focus ring).
- Coral `#FF5B35` (hover `#FF7350`), coral-soft `#FFE9E2`, on-coral `#121212`. Lagoon `#0E7C66` (live/success only), warning `#A3530A`, danger `#C81E3A`, sun `#FFD23F` (fill only, never text; "not used on public pages since 2026-11-15").
- Dark mode has a full mirrored set (paper `#121110`, panel `#181614`, ink `#FBF9F6`, link `#FF8A6B`, lagoon `#3DD6B0`), switched by `data-gojo-theme` or system preference; `.gojo-tone-light` re-applies light roles inside "the landing page's ink bands, which are dark by design in both modes" (tokens.css lines 64-125).
- Rules: "coral is for the one action you want people to take (one coral button per screen) and may also fill decorative panels on public pages, always with ink text (white on coral fails contrast). Dark buttons and dark sections are ink." No green+yellow+red together (stay neutral for every region). Body text always ink, never white on coral (README lines 60, 87-88).
- Palette history: replaced "Terracotta Earth (clay and teal)" on 2026-11-15 (README line 41).

**Typography** — [brand/README.md](brand/README.md) lines 66-75; [brand/tokens.css](brand/tokens.css) lines 31-56
- Outfit 700 (headings, wordmark); Fraunces 500 ("the landing page's headlines only ... loaded on that page alone"); Inter 400/500/600 (UI/body); Noto Sans Ethiopic (Amharic, Tigrinya, Ge'ez script). "No other faces in the builder."
- Type scale: 14 (notes/labels only), 16 (body), 18, 22, 28, 36, 48 px.

**Spacing and shape** — README lines 77-79; tokens.css lines 36-61
- 4 px scale: 4, 8, 12, 16, 24, 32, 48, 72. Side margins 16 px phones / 24 px tablet+; 24 px between cards; 48-72 px between page sections. Radii 8 / 12 / 20 px.
- Tappable >= 44 px tall on phones, 36 px desktop.

**Logo** — README lines 1-37, 81-88
- Mark: coral globe with an Ethiopian gojo (hut) cut out, finial on the roof, ink door; wordmark "gojo" in ink, "line" in coral. Amharic lockup ጎጆላይን exists, plus reversed, stacked, one-colour, wordmark-only and a simplified mark for <= 48 px.
- Don't stretch/rotate/recolour or add shadows/gradients; clear space >= half the mark's height; one-colour version on photos.
- Open items before launch: test the mark with 5-10 customers, "Have a designer refine curves and spacing", trademark search (README lines 90-94).

**Quality bar** — [docs/QUALITY.md](docs/QUALITY.md)
- Design (lines 5-13): only brand tokens; mobile-first at 360 then 768 and 1280, no horizontal scroll; body >= 16 px, button/tab/chip labels may be 14 px, small notes 12 px; line length 60-75 chars; every screen has designed empty, loading (skeletons, not spinners), error and success states; "Amharic is a first-class layout: test every screen with Amharic strings, which run longer and taller"; plain language (no "deploy", "repository"); generated sites "at most 2 fonts", never lorem ipsum.
- Accessibility (lines 15-20): WCAG 2.2 AA, 4.5:1 text contrast, real buttons/links/labels, visible focus, skip link, correct `lang` on Amharic text, axe in Playwright on every main page with zero serious/critical issues.
- Performance (lines 22-38): builder Lighthouse mobile >= 90, LCP <= 2.5 s, INP <= 200 ms, CLS <= 0.1, first-load JS <= 200 KB gzip; generated sites Lighthouse >= 95, LCP <= 2.0 s, CLS <= 0.05, JS <= 50 KB gzip (Preact; CI fails over 50 KB). Fonts self-hosted, subset, `font-display: swap`; preload at most one font per page. AI: time to first token <= 2 s, first preview <= 60 s.
- Tone: [CLAUDE.md](CLAUDE.md) — every user-facing string through i18n (`en`, `am`); "Mobile-first: every screen works at 360 px wide on a slow connection."

**Planned or completed design work** — [docs/ROADMAP.md](docs/ROADMAP.md)
- The landing page has been redesigned several times: line 61 (live hero demo), line 69 (real start box in the hero, 12 template pictures, measured numbers, woven-border motif), line 71 (Paper and Coral palette, centred prompt-first hero), line 72 ("Landing page rebuilt after Zite and the builders it compares: floating menu, serif headline, a showcase of the real builder switched by business chips, prompt section, steps on ink with colour panels"), line 77 (motion: self-playing demo, marquee, before/after slider, counting numbers), line 177 (script-light static home page for signed-out visitors, `lib/landing/lite`).
- Builder redesign (line 68) and signed-in area redesign "after Lovable and other AI builders" (line 74; research in `docs/research/builder-ux-2026-11.md`).
- Open: "AI photos and logo" (line 168, unchecked). Budget notes: builder first-load JS 204.7 KB vs 200 KiB budget, "only 143 B to spare" (line 227); /am landing TBT work (line 228); landing LCP measured 3.4-3.75 s in one loaded-machine run vs 2.5 s budget (line 269); many Amharic strings await native-speaker review (lines 238, 260, 264, 287).

### Inferences
- A redesign has little JS headroom on the builder (any new first-screen UI must remove weight elsewhere) and must keep a single coral CTA per screen and the serif-only-on-marketing rule.
- The landing page has been rebuilt roughly five times in a month, each time adding motion/demo layers; this churn itself is a signal the page lacks a settled concept.

### Gaps
- `brand/tailwind.preset.js` and `docs/PRD.md` were not read line by line (token names are listed in README line 62); no conflicts with tokens.css are expected but unverified.

## Current public pages and builder screens, section by section

### Takeaway
The home page is long (11 content sections plus header/footer) and demo-heavy: a Fraunces headline with a coral brush stroke, a self-playing builder demo switched by business chips, then a second prompt box, stats, a moving audience marquee, steps, a video, six feature cards, FAQ and a closing CTA. Templates and Pricing are conventional (filterable grid; three-tier cards plus comparison table). The builder is a chat + phone-framed preview with tabs for Preview, Photos and Versions.

### Cited Findings
**Home `/en`** — code [app/[lang]/page.tsx](app/[lang]/page.tsx) lines 51-140; live https://gojoline.afridea.et/en
- Chrome: reading-progress bar and two fixed vertical hairlines at the page edges on xl screens (page.tsx lines 52-54). Header nav: Templates, How it works, Prices; Sign in, አማርኛ switch, dark-mode toggle, "Start free" button (live).
- 1 Hero (`components/landing/hero.tsx`): h1 "Build your home online" in Fraunces (`display`), size `clamp(1.6rem,7.6vw,4.75rem)`, with a hand-drawn coral SVG brush stroke under "home online" (hero.tsx lines 20-28); muted subtitle; underlined "Watch how it works (6 min)" link; a `hero-glow` background. Then `LandingStage`: business chips Café, Hotel, Clinic, Shop, Personal + "More"; a demo window with a café chat, a six-step build list, Phone/Computer toggle, a Telegram booking notification, "Pause the demo" (live).
- 2 Three "pillars" under the demo: Build by chatting / Bookings on Telegram / Paid in Birr, top-bordered list items with lucide icons, and "See all 32 templates" link (hero.tsx lines 51-68).
- 3 Prompt section "What should your website have?": textarea, five example prompts, site language (English / Amharic / Both), "Build my site", "Free to start. No card needed.", plus an Install-app button (hero.tsx lines 71-83; live).
- 4 "Gojoline in numbers" (`Proof`): ~1 min to a first site; "30 of 30 test sites built right the first time"; 32 templates with four thumbnails; Bole Buna House in 2 languages; footnote "measured on our own test builds, November 2026" (live).
- 5 Marquee "Made for businesses, communities and people": 32 audience tags with a pause button.
- 6 "How it works" / "From a sentence to a live site": 3 steps (Describe it, Watch it appear, Publish it) with an EN/AM toggle, build progress, live address and Telegram alert; per ROADMAP line 72 these are "steps on ink with colour panels".
- 7 Video "See Gojoline work, start to finish": 5 min 40 s video, 13.1 MB download, "Read the full guide".
- 8 Features (6 cards, each with a mini UI mock): Amharic and English; Forms that reach you; Edit by chatting; Pay in Birr (Starter 499 Birr/month); Your own address; Safe and fast (`components/landing/features.tsx`).
- 9 FAQ (7 items). 10 Final CTA "What will you build?" with Start free + Templates. Footer: tagline "Your home online.", "Made in Addis Ababa", Product / Help / Legal columns, three bullets (Paid in Birr; Amharic and English; Your site stays yours).

**Amharic home `/am`** — live https://gojoline.afridea.et/am
- Same structure; h1 "ጎጆዎን ኦንላይን ይገንቡ". Skip link translated. Sample business content stays English ("Bole Buna House", tagline), as do install instructions ("Share", "Add to Home Screen", "Safari"); plan names are transliterated (ስታርተር, ቢዝነስ). The hero h1 uses `leading-[1.3]` for Amharic vs `1.08` for English (hero.tsx line 20).

**Templates `/en/templates`** — live https://gojoline.afridea.et/en/templates; `components/landing/templates-browser.tsx`
- Hero "Start from a real site" / "Pick the one closest to what you need. Make it yours by chatting." and a "32 results" count.
- Filters: "Includes" checkboxes (prices or menu, booking/order form, gallery, team, times, reviews, map) and 22 "Style" tags (Elegant, Bold, Clean, Warm, Luxe, Industrial, Tiles, Soft, Cinematic, ... Gallery).
- Category tabs (All + 8 categories) and a grid "All templates (32)", each card with category label, name, short description. Then the shared final CTA and footer.
- Each template has a detail page `app/[lang]/templates/[id]/page.tsx` (ROADMAP line 85: breadcrumb, "Designed for", "What's included", browser and phone frames, "Used by N businesses").

**Pricing `/en/pricing`** — live https://gojoline.afridea.et/en/pricing; `components/pricing/*` (billing-toggle, offer-price, plan-highlights, pricing-extras)
- Hero "Simple prices in Birr" with Monthly/Yearly toggle ("2 months free").
- Three cards: Free (0 Birr: 1 site, 10 AI changes/month, badge, 100 form answers, 50 MB); Starter, "Recommended", 399 Birr/month launch offer (was 499), 3,992 Birr/year; Business 1,039 Birr/month (was 1,299), 10,392/year, up to 3 sites.
- 16-row comparison table; "Good to know" bullets; Extras (30 changes for 249 Birr; done-for-you setup "price on request" via Telegram); FAQ (7, the same as home); final CTA.

**Other public routes** (from `app/[lang]/`): sign-in, showcase, guide, website-for/[sector], waitlist, feedback, report, privacy, terms, components (developer page), claim/[slug].

**Builder** — `components/builder/`
- `builder.tsx`: tabs chat / preview / photos / versions (lines 46-50); "No code view: owners change their site through the chat and the dashboard" (line 48); looks picker, blocks dialog, versions, photos and upgrade dialog are lazy-loaded (lines 36-44); a usage note under each AI answer ("Used 2 changes · 18 left", lines 26-30).
- Other screens: `top-bar.tsx`, `start-box.tsx` (describe your business, with ideas), `preset-start.tsx`/`template-setup.tsx`, `build-timeline.tsx` (understand → writing → checking → ready), `preview-panel.tsx` (phone frame with live address bar, `--gojo-device` colour), `looks-dialog.tsx` ("Try another look" with thumbnails of all 22 styles, ROADMAP line 165), `blocks-dialog.tsx` (13 ready blocks, ROADMAP line 171), `domain-section.tsx`, `ready-card.tsx`, `showcase-opt-in.tsx`, `cv-card.tsx`.

### Inferences
- The home page tells the same story three times (hero demo, "How it works" steps, a 6-minute video) and repeats the three pillars again in Features and the footer bullets; a redesign could consolidate.
- Two prompt surfaces exist on the first screens (demo chips and a separate prompt box further down), so the primary action is split.

### Gaps
- The builder and sign-in screens were not viewed live (sign-in required / forms not to be submitted); descriptions are from code and ROADMAP only.
- Template detail pages and the showcase page were not fetched live.

## Generated customer sites (templates/site)

### Takeaway
Customer sites are one Vite + React (Preact at runtime) template driven entirely by `src/site.json`, with ~30 section types, many layout variants, 7 heading fonts, about 22 art-direction "styles" and 32 presets. This is a rich, opinionated system, far richer visually than the builder's own marketing pages.

### Cited Findings
- Model: "Every change is an edit to `src/site.json`"; the shape is `Site` in `src/lib/types.ts` ([templates/site/TEMPLATE.md](templates/site/TEMPLATE.md) line 3).
- Section components in `templates/site/src/sections/`: About, Booking, Cards, Contact, Cta, Custom, Detail, Faq, Footer, Form, Gallery, Give, Header, Hero, MapEmbed, Marquee, Menu, Pay, Posts, Quote, Reviews, Schedule, Services, Stats, Steps, StickyActions, Tabs, Testimonials, Timeline.
- Variants (TEMPLATE.md lines 36-60): hero `split`, `centered`, `banner`, `immersive`, `portrait`, `poster`, `bento` (with `facts`, `stamp`, `frame`); cards `grid`, `feature`, `scroll`, `people`, `stack`, `index`, `pricing`; menu `list` / `table`; services `bento` / `list` / `numbered`; schedule `list` / `tiles` / `week` with Gregorian, Ethiopian and Hijri dates; gallery `mosaic` / `scroll` / `wall` / `prints`; stats / marquee / cta tones `dark`, `soft`, `primary`.
- Local features: Telegram ordering with order numbers and `/track-order`; bookings with `/my-booking`; Telebirr and Ethiopian bank `pay` sections; `give` donations; owner-approved reviews only; sold-out switches; detail pages (TEMPLATE.md lines 143-215).
- Drawings (`image.art`) instead of empty boxes when there is no photo: coffee (a jebena), food, hotel, clinic, school, fashion, church, mosque, event, people, home, mountains, portrait, dashboard, etc. (lines 70-90).
- Fonts (lines 219; [templates/site/FONTS.md](templates/site/FONTS.md)): `classic` Fraunces, `elegant` Cormorant Garamond, `modern` Outfit, `grotesk` Bricolage Grotesque, `friendly` Nunito, `condensed` Archivo (+ narrow Ge'ez cut for Amharic headings), `editorial` Newsreader. Body uses the visitor's system font; per-site Ge'ez subset ~29-33 KB instead of 80 KB.
- Styles (`theme.style`, line 221): warm (default), editorial, bold, clean, luxe (tibeb band), swiss (numbered sections, hazard stripe), bento, organic (scalloped edges), cinematic, brutal, calm, kinetic, grand, avant, precise, monochrome, drafting, noir, folio, estate, museum, voyage — 22, matching the 22 style tags on the templates page.
- Presets in `templates/site/presets/` (32): agency, architect, bakery, boutique, business, cafe, clinic, construction, dining, estate, events, exhibit, fashion, folio, garage, gym, hotel, mosque, ngo, personal, pharmacy, real-estate, resort, salon, school, shop, software, studio, tours, training, voyage, worship.
- A per-business table of recommended home-page order, "from studying the best sites in each field" (lines 92-131), with shared rules: "one main action, repeated with the same words (hero, middle, end); prices visible ...; the offer before the story; real numbers or none."
- Motion built in: hero words rise, photos wipe in, counters, reading-progress bar, header CTA on desktop, large footer name; respects reduced motion (lines 217-237).

### Inferences
- The generated-site system already encodes art-direction knowledge from leading builders; Gojoline's own marketing pages use one fixed look (Paper and Coral) and do not show off this range beyond thumbnails.

### Gaps
- The template's base `styles.css`/`design.css` and the visual output of each style were not inspected; judgements about how the 22 styles actually look need screenshots (`scripts/showcase-shots.mjs`).

## Visible weaknesses (observations against the brand rules and QUALITY bar)

### Takeaway
The main weaknesses are length and repetition on the home page, a demo-first hero whose first paint on phones is mostly an empty dark device frame, a few hard-coded colours outside the token set, mixed-language leftovers on `/am`, and performance budgets already at the limit.

### Cited Findings
- Length/repetition: the live home page has 11 content sections; the three pillars, the "how it works" story and the FAQ appear in several places (hero pillars, Features, footer bullets; same FAQ on home and pricing) — https://gojoline.afridea.et/en, https://gojoline.afridea.et/en/pricing.
- First screen on a 390 px phone (viewed in this session, dark mode): headline, subtitle, "Watch how it works" link, a "Café" dropdown, then a large dark phone frame whose content area was blank at capture time apart from the address "bole-buna.gojoline..." and a "Ready to publish" pill; the "Start free" CTA is only in the header. The blank area may be content still loading; not confirmed — https://gojoline.afridea.et/en.
- Hard-coded colours instead of tokens: `text-white` on `bg-ink` chips and bubbles and `bg-lagoon` badges in `components/landing/features.tsx` lines 38, 56, 68, 70; `hover:bg-white/60` and `bg-white` in `components/landing/hero.tsx` lines 32 and 81. In dark mode `--gojo-ink` becomes `#FBF9F6` (tokens.css line 96), so white text on `bg-ink` would be light-on-light unless the section forces light tones; this needs checking.
- Coral rule tension: the hero brush stroke and feature mock icon (`bg-coral`, features.tsx line 84) are decorative coral, which the rule allows on public pages, but the header "Start free" and the in-page "Build my site" both compete as the primary action on the same screen.
- Amharic page: sample business content and install instructions remain in English, and plan names are transliterated — https://gojoline.afridea.et/am. The page-text extraction of the `/am` stats read "22ቋንቋዎች" where English reads "2 languages", possibly a count-up digit run into the label (unconfirmed artefact of text extraction). Many Amharic strings are still flagged for native-speaker review (ROADMAP lines 238, 260, 264, 287).
- Dated/generic signals: the hero formula (serif headline + coloured underline stroke + glow + product demo window + three icon pillars + logo-less stats + marquee of tags + FAQ accordion + "What will you build?" CTA) follows a common 2024-2026 AI-builder pattern; ROADMAP line 72 says it was explicitly modelled "after Zite and the builders it compares".
- Templates page: 22 style tags with names like "Bold blocks", "Experimental", "Notebook", "Candlelit" are a dense filter row for non-technical owners, alongside 7 feature checkboxes and 9 category tabs — https://gojoline.afridea.et/en/templates.
- Pricing: launch-offer strikethroughs on both paid tiers plus a yearly toggle, 16-row table, extras and FAQ make a long page; the features card on home still says Starter "499 Birr / month" while pricing shows 399 Birr with the offer (home feature card vs https://gojoline.afridea.et/en/pricing).
- Performance at the edge: builder first-load JS 204.7 KB vs 200 KiB budget; one landing LCP run of 3.4-3.75 s vs 2.5 s budget; /am TBT flagged (docs/ROADMAP.md lines 227-228, 269).
- Logo still awaits designer refinement and customer testing (brand/README.md lines 90-94).

### Inferences
- A redesign that adds more motion or demo weight to the home page will fight the LCP/TBT budgets; consolidating sections and making the first screen a real, light prompt (with the demo below) would serve both conversion and budgets.
- The price inconsistency (499 vs 399) likely comes from the features card reading the list price (`prices.starter_month`, app/[lang]/page.tsx line 124) rather than the offer price.

### Gaps
- No Lighthouse or axe run was done in this session; contrast issues in dark mode are suspected from code, not measured.
- Desktop (1280 px) layout was not seen at full width (the browser pane was ~560 px wide).
