# Gojoline build roadmap

Work top to bottom. Each task is a vertical slice: build it, test it, tick it, commit, push. Record choices in `docs/DECISIONS.md`.

## Slice 0: Foundation
- [x] Next.js App Router + TypeScript strict + Tailwind + shadcn/ui, brand tokens and fonts (Outfit, Inter, Noto Sans Ethiopic)
- [x] Scripts: dev, build, typecheck, lint, test (Vitest), e2e (Playwright)
- [x] i18n (en, am) with language switch; Amharic layout check
- [x] Favicon, app icons, manifest and social image from `brand/`
- [x] Landing page in brand (EN + AM) with waitlist form
- [x] GitHub Actions CI: typecheck, lint, test, npm audit, Lighthouse CI budgets
- [x] Security headers and CSP middleware; Dependabot config
- [x] Playwright + axe accessibility checks wired into e2e

## Slice 1: Core loop (prompt → site → preview → edit)
- [x] `templates/site/` Vite + React template with sections library (hero, about, menu/services, gallery, contact, map, footer)
- [x] `LLMProvider` (Anthropic SDK, streaming, prompt caching, cost logging)
- [x] Agent loop with file tools and capped auto-fix
- [x] `SandboxProvider` (Vercel Sandbox) with pre-installed snapshot and preview URL
- [x] Builder UI: chat, live preview iframe, code view, mobile layout
- [x] Version history and restore
- [x] Eval set (30 prompts EN + AM) and runner reporting success, cost, time

## Slice 2: Accounts and data
- [x] Neon + Drizzle schema and migrations
- [x] Better Auth (email + phone), projects list
- [x] Persist projects, messages, versions, AI usage

## Slice 3: Publish
- [x] `PublishProvider`: build and publish static site to `name.gojoline.site` (Vercel fallback on `gojo-<name>.vercel.app` until Cloudflare credentials and the domain exist)
- [x] SEO basics in template (prerender, meta, sitemap)
- [x] Custom domains (paid; switched on per plan once billing lands in Slice 6)

## Slice 4: Gojoline Cloud (simple full-stack)
- [x] Public Data API for forms, lists, uploads with per-site keys and rate limits
- [x] Template components: contact/booking/order forms, editable lists
- [x] Owner dashboard (submissions, list editing), owner login

## Slice 5: Telegram
- [x] Bot: link owner chat, form notifications
- [x] Bot edits: text, prices, photos through the agent

## Slice 6: Billing
- [x] Plans, credits ledger, metering per AI edit
- [x] Manual payments: receipt upload, admin approval, audit log

## Slice 7: Trust and safety + admin
- [x] Content checks on prompts and pages before publish
- [x] Verification before publish, report-abuse link, takedown
- [x] Admin panel: payments, reports, sites, costs

## Slice 8: Beta readiness
- [x] All templates (10 industries) in EN + AM
- [x] Sentry, uptime checks, error pages
- [x] Privacy policy and terms pages (to be reviewed by a lawyer)
- [ ] Eval targets met (see PRD): all met except the Amharic quality score (needs a native-speaker review)

## Launch polish (2026-11-15)
- [x] Email sign-in codes (Resend, `afridea.et`) and Google sign-in, live in production
- [x] Manual payments with admin-editable payment details and prices
- [x] Landing page redesign: live hero demo with the build steps, templates, pricing in Birr, FAQ
- [x] Installable app (PWA) with offline page
- [x] Builder asks which languages the site should have (English, Amharic or both) before the first build
- [x] Live build timeline in the chat (understanding, writing, checking, fixing, ready)
- [x] Admin dashboard: overview KPIs, needs-attention list, 30-day charts, owners search, dark mode
- [x] Site template: motion and depth (CSS only, reduced-motion safe), bento services, editorial gallery, timeline section
- [x] Personal website / portfolio template (12 templates in total)
- [x] Builder redesign: one top bar, describe-your-business start box with ideas, next-step suggestions, phone-framed preview with a live address bar, Photos tab and add-photo button in the chat, version timeline
- [x] Landing page rebuilt: real start box in the hero (carries the description through sign-in into a build), pictures of the 12 real template sites, measured numbers, woven-border motif, waitlist moved to its own page
- [x] Site template upgrade: 16 drawings in the site's colours instead of empty boxes, real heading fonts, questions and call-to-action sections, a call bar on phones, fuller footer; all 12 presets updated
- [x] New brand palette "Paper and Coral" (light and dark tokens) across the app; landing page restyled with a centred prompt-first hero
- [x] Landing page rebuilt after Zite and the builders it compares: floating menu, serif headline, a showcase of the real builder switched by business chips, prompt section, steps on ink with colour panels
- [x] Templates and Prices on their own pages with menu links; landing showcase in brand colours only
- [x] Signed-in area redesign after Lovable and other AI builders: sidebar / phone drawer with changes-left meter, greeting + one prompt box, site cards with live state, real template pictures, free Undo under each AI change, changes left in the builder (research in `docs/research/builder-ux-2026-11.md`)
- [x] Dark mode for the signed-in area; one compact type scale on every screen
- [x] Site dashboard Overview: live status and sharing, real numbers, 14-day answers chart, latest answers, setup checklist
- [x] Landing page motion and interactive sections (self-playing demo, marquee, before/after slider, counting numbers); public pages adapt to signed-in visitors

## Niche templates (2026-11-16)
- [x] Research per niche: the best sites of each kind, written up as briefs (`docs/research/templates/`)
- [x] Sample-photo library (141 photos, free commercial licences) with a catalogue; only the photos a site uses reach its sandbox and its published files
- [x] Site template: four styles, two more heading fonts, full-screen and portrait heroes, picture cards, stats, steps, schedule and quote sections
- [x] All templates rebuilt on the research with real photos, in English and Amharic, plus two new ones (company, salon): 14 in total
- [x] Template preview pages: every page and section of a template, computer and phone, before it is picked
- [x] Template pages v2: categories with link chips, breadcrumb, "Designed for", "What's included" backed by the template's sections, browser and phone frames, details column on large screens, "Used by N businesses" (verified owners with a live site, shown from 10); design, performance and security reviews run and fixed (2026-11-16)
- [x] Motion and interaction kit in the site template, from motion research on the best sites of each niche; all 14 templates use it
- [x] Template previews run the real site (live demos inside Gojoline), on computer and phone

## Credits and discounts (2026-11-16)
- [x] Request sizes (small 1, medium 2, large 4 changes) sized by Claude Haiku with a word-list fallback; bigger requests ask first in the builder and on Telegram; multi-change debit and refund, atomic
- [x] AI cost cap per request (US$0.15 per change, first build US$0.40) and fewer agent turns for small requests; the site is never left half-written
- [x] Admin → Settings → Changes (credits): monthly changes, rollover, pack size, changes per size, cost cap (audited, from the next monthly top-up)
- [x] Plan page: next monthly date, rollover, bought changes, changes per size, history of every change; builder shows what each answer used, low and zero notes
- [x] Discount codes and launch offer (Admin → Discounts), price shown before sending, use counted on approval

## Site dashboard v2 (2026-11-16)
- [x] Site dashboard v2: Home (QR poster, share, next step, private visitor numbers), Messages (New/Replied/Done, call and WhatsApp links), Business info (live on the site without AI), Content (lists and photos together), Settings (Telegram, address, offline switch, Google and share preview, earlier versions); privacy-friendly visit counting with a daily rollup
- [x] Content section removed from the site dashboard (2026-11-16): menus, products, lists and photos change through the AI, which uses changes; old Content links open Home
- [x] Launch offer made flexible (optional last day, one-click switch, own name in both languages) and admin made denser (2026-11-16)

## Upgrade, install and payments (2026-11-16)
- [x] Upgrade dialog when an owner runs out of changes (refused, sending at 0, once a month after the last change); plans and the top-up with real prices and the offer; goes to the payment form with the product chosen
- [x] Install pop-up for signed-in owners (bottom sheet / corner card, after the first site or from the second visit, “Not now” for 14 days), one shared install hook with the menu item
- [x] Plan and payments redesign: summary, plan cards with monthly/yearly, payment in three steps with copy buttons, checking status with a timeline, history with status chips (folded on phones); admin labels name the account holder and number

## Feedback (2026-11-17)
- [x] Owner feedback: Send feedback (sidebar, builder menu, after publish) with type, message, optional rating and screenshot, page/language/device captured; My feedback with status, reply and an unread badge; admin Feedback tab with filters, status and reply (audited), new feedback in Needs your attention; 10 per owner and 30 per network an hour

## Builder polish (2026-11-17)
- [x] Free first builds finish: the first-build cost cap is an admin setting (default US$0.75 from measured runs, hard limit US$2), the next turn's input is estimated as cache reads (a cold first turn no longer ends a finished build as “stopped part-way”), and near the cap the agent is told “Budget low: finish now” and completes every requested section
- [x] AI replies render a safe markdown subset (bold, italic, code, lists, line breaks) in the builder chat and the progress card; Telegram replies are escaped HTML with bullets
- [x] Progress card follows real agent steps: understanding, planning, writing (with the sections being written), checking, fixing, finishing up, saving, ready (en, am)
- [x] Review fixes (design, performance, security): wrap-up threshold scaled to the budget, strict budget for free builds, budget note inside tool results, no file paths sent to the browser, one quiet status line on the progress card, deferred markdown parse, no Ethiopic italics, admin form keeps typed values, cap-specific errors

## Growth loops (2026-11-18)
- [x] Badge fix: “Made with Gojoline” is a small pill linking to the app's own address (`/{lang}?ref=site_<slug>` plus utm tags), never gojoline.com; only the plan decides, and publish adds it outside the site's app (shadow root, inline `!important`) so the site's CSS can't hide it
- [x] Sign-up sources: first touch (`?ref=`, `utm_source/medium/campaign`, or the referring host) kept in the first-party `gojo_src` cookie by the proxy (never replaced, 90 days, httpOnly), saved once per new account in `signup_sources` (migration 0018); Admin → Overview shows “Where sign-ups came from” (badge, referral, Telegram, TikTok, Facebook, LinkedIn, QR, other, direct) for 7 and 30 days
- [x] Referral credits: each owner's invite link `/{lang}?ref=u_<code>` on the Plan page (copy, share on Telegram, how many joined) and “Invite a business” in the sidebar; when an admin approves the invited owner's first real payment, both get one month of Starter's AI changes (ledger reason `referral`); self-invites blocked (same account, mailbox, company domain or phone), one reward per invited owner, at most 5 inviter rewards a month, audited; Admin → Growth lists invites (migration 0019)
- [x] Share previews for customer sites: every page has og:title, og:description, og:type, og:site_name, og:locale (+ alternates), og:url, og:image (the owner's share picture, else the page's or home page's hero photo) with og:image:alt, and twitter tags, so a link pasted in Telegram shows a card; template demos rebuilt (badge and report links on our own host)
- [x] Review fixes: referral rewards only for plan payments, the first-touch cookie cleared at sign-up, same-device invites blocked and same-network ones flagged in the admin's payment review (“Invited by …”), the monthly cap counted under a row lock and the reward in one transaction; an invite link replaces an earlier non-invite source; showcase cards from the published version only (name and a 640 px WebP), cached list and long-cached thumbnails; template JS trimmed (badge out of the template, preview-only chunk left out of published builds); copy and accessibility fixes
- [x] Public showcase: owners opt in from dashboard Settings (“Show my site in the Gojoline showcase”, off by default); `/{lang}/showcase` lists opted-in live sites (not resting, taken down or hidden) with the hero photo (served by our own route), name, sector and link; admins hide or show entries from Admin → Growth (audited); in the footer and sitemap (migration 0020)
- [x] Sector pages for search: `/{lang}/website-for/<sector>` for café, restaurant, church, mosque, school, salon, shop, hotel, clinic, wedding, NGO and portfolio, each with its own headline, intro, 3 benefits, 3 questions, the matching template's preview and a start button with that template chosen, WebPage + FAQPage JSON-LD, links to the other sectors, in the sitemap

## First-build preview (2026-11-18)
- [x] No starter template during a first build: a building placeholder in the device frame (site outline, current step, elapsed time, “Usually about a minute”; still under reduced motion; en, am, dark, 360 px), the site fades in once its frame has loaded, a failed first build shows the recovery message; later edits and template starts unchanged; progress label lists the newest three sections cleanly (“and 2 more”)
- [x] Review fixes: the built site loads under the placeholder (inert) for an instant reveal, no preview re-render on streamed text, clock stops when the request ends, no frozen progress bars under reduced motion, clearer failure copy, section names as nouns (en) and quoted (am), ሰከንድ in full

## Form and progress fixes (2026-11-19)
- [x] Bookings on published sites: the Data API's form schema is the site template's own (`formSectionSchema`), so a form with a small label above it (`eyebrow`) is registered at publish; a form that can't be registered stops the publish before anything is deployed (`form_invalid`, en/am) instead of going live broken; a test builds every form kind with every field type and every optional property and checks it is registered; lists checked against every preset
- [x] Progress card shows only fixed step labels and whitelisted section names: the model's streamed words (working notes such as “#B85C7A (contrast vs #FCF7F6…)”) never leave the server; the reply arrives with “done”; the browser also drops any section name that isn't a template section type
- [x] A short clarifying question (no file written, no build, at most 2 turns, under one small change's AI cost) gives back at most a small request's changes, on its own cap of 3 answers a day (apart from the 12-a-day failure refunds); the chat footer says “No changes used · {left} left” (“1 left” singular in both languages); a run that built, took longer, cost more, was stopped at its cost cap or was abandoned is still charged
- [x] Review fixes: the reply is only a final turn that ended on its own (else a fixed en/am message); “Still working: bigger sites take up to a minute” after 15 s on one step, announced once; the chat follows new sections and edits; `forms-check` also flags saved form definitions the schema no longer reads and runs in a READ ONLY transaction; Amharic wording
## Art directions and new templates (2026-11-18)
- [x] Slice 1: three art directions (luxe, swiss, bento), poster and bento heroes, a price table with units, a highlight colour, two heading fonts and a narrow Ge'ez cut; fashion, construction and garage templates (17 in all); design, performance and security reviews fixed
- [x] Slice 2: five more art directions (organic, cinematic, brutal, calm, kinetic), pricing plans, a week timetable and prints; bakery, studio, training, pharmacy and gym templates (22 in all); size-matched fallback faces for the Latin heading fonts; design, performance and security reviews fixed (2026-11-19)

## Luxury hotel template (2026-11-20)
- [x] `grand` art direction (luxury hospitality: oversized serif, champagne hairlines and frames, asymmetric photos that open like curtains and drift in their frames, numbered suites, guests' words between hairlines, full-width photo call to action, phone menu as a sheet of serif links) and a 23rd starter, `resort` (a luxury hotel: suites, experiences, a destination band, journeys, reservations), in English and Amharic, from photos already in the library; design, performance and security reviews run and fixed

## Creative agency template (2026-11-20)
- [x] `avant` art direction (experimental studio: black and white with one electric colour, huge grotesque words that drop in and drift apart, numbered sections, a broken grid of work with titles over grey photos that colour and bend on hover, services as a numbered index, featured work with boxes over full-width pictures, a statement band, a full-screen contact band, a cursor ring and leaning buttons) and a 24th starter, `agency` (Kebero Studio), in English and Amharic, from library photos; design, performance and security reviews run and fixed

## Template collection from the founder's ten briefs (2026-11-20)
Each brief becomes its own art direction and starter, so no two look like variations of one design. Built one slice at a time, in the founder's order, each with design, performance and security reviews before merging.
- [x] Luxury hotel: `grand` + `resort`
- [x] Creative agency: `avant` + `agency`
- [x] SaaS / software product: `precise` (Swiss minimal, product interface drawings in the site's colours) + `software` ("Lemlem"); design, performance and security reviews run and fixed
- [x] Fashion e-commerce: `monochrome` (a magazine shop, black and white) + `boutique` ("KUTA"); the existing `fashion` stays as the tailor/made-to-measure site; design, performance and security reviews run and fixed
- [x] Architecture and interiors studio: `drafting` (a drawing sheet) + `architect` ("Meskot Architects", photos from the real-estate and interior library); design, performance and security reviews run and fixed
- [x] Fine dining: `noir` (the page turned dark from the theme's own colours) + `dining` ("ESAT", photos from the café and banquet library); design, performance and security reviews run and fixed
- [x] Creative portfolio: `folio` (a developer's notebook, kinetic name, interactive index, cursor) + `folio` starter beside `personal`; design, performance and security reviews run and fixed
- [x] Luxury real estate: `estate` (a property magazine) + `estate` starter ("Gara House Properties") beside `real-estate`; design, performance and security reviews run and fixed
- [x] Immersive travel: `voyage` (chapters as full-screen photos) + `voyage` starter ("Meda Journeys") beside `tours`; design, performance and security reviews run and fixed
- [x] Art gallery or museum: `museum` (white walls, works shown whole with wall labels, an uneven hang, a red dot for sold, the lights coming up on each work) + `exhibit` ("Gize Contemporary", 12 new Pexels photos); design, performance and security reviews run and fixed. Also fixed on the way: seven styles hid split, centred and portrait heroes

## User guide (2026-11-19)
- [x] “How to use Gojoline” at `/{lang}/guide`: 720p video with captions and chapters (en, am), sticky contents on large screens and a folding one on phones that jumps the video, ten sections with steps, tips and real screenshots, questions, “Build your website”; real plan prices, change sizes and limits; links from the sidebar, the empty start screen, the dashboard Home, the public footer
- [x] Guide reconciled with main (2026-11-27): both review-fix sets kept; main's re-recorded Lalibela video with the review edits burned in again (email-only sign-in, the Settings caption says Telegram is on Starter and Business, sample phone 0900 000 000); the Plan steps follow the tabbed Plan page (menu under your name or the changes-left card, Pay, History, Invite); a question on "building paused"
- [x] Telegram alerts only on paid plans (founder, 2026-11-27): form answers reach the owner's Telegram only when the plan has `telegramNotify` (fails closed); Free owners see the card with “Available on Starter and Business” and Upgrade, can't make a new link (403), and a link made earlier stays (no alerts; they resume after an upgrade without relinking); bot edits refused without `telegramEdits`, also when the check is missing; Home's Telegram step leads to the plans on Free; landing copy says paid plans; unit and e2e tests and the sitemap; unit tests (chapter and time parsing, WebVTT, files) and e2e (en/am at 360 and 1366, contents jump, captions, preload none, entry points, axe, no sideways scroll)

## Customers (2026-11-30)
- [x] Telegram ordering: Add on priced items, basket, order sent to the owner's Telegram/WhatsApp with everything written; kept in the dashboard; agent turns it on for sellers (evals/ordering.eval.ts); "Take orders on Telegram" suggestion in the builder
- [x] Get-customers kit: a "Get customers" dashboard tab with a visitor goal and six steps (Google Maps listing guide and check, Telegram share, WhatsApp status picture, ready message in EN/AM, social bio link and square picture, QR code), next step open, done steps folded and saved
- [x] Personal website from a CV: upload a PDF on a new site, the notes fill the message box (private details left out), then the first build makes a personal site (evals/cv.eval.ts)
- [x] One-tap looks: "Try another look" picker with real thumbnails of all 22 styles, applied as a new version without AI (Undo brings the old look back), optional "Keep my colours"
- [x] News posts on sites: a posts section (newest first, own link per post, Ethiopian + Gregorian dates in Amharic), "Post news" in the builder, /news page and home teaser created on first post (evals/news.eval.ts)
- [x] Detail pages: projects, rooms, products and listings open a page of their own (story, facts, photos, next one; the photo moves from the card into the page), written by the agent from the owner's story (evals/detail.eval.ts)
- [ ] AI photos and logo (the founder is looking for a free image service)
- [x] Pay-by-transfer block on sites ("How to pay": telebirr and bank accounts with copy, receipt to Telegram/WhatsApp), one reminder email to owners who built but never published, own-address (.et/.com) guide in the Publish window
- [x] Section registry (2026-12-01): one entry per site section in `templates/site/src/sections/registry.ts` (schema, en/am names and purpose, category, anchor, one-tap blocks with [placeholder] starters); the schema union and App's renderer come from it; tests check every type has a schema, component, TEMPLATE.md row and valid starters in en, am and both
- [x] "Add a section" in the builder (2026-12-01): a gallery next to "Try another look" with 13 ready blocks by category (questions, steps, times, news, testimonials, numbers, gallery, team, pricing, how to pay, contact, map, call to action), page and place to choose; added as a new version without the AI or credits, Undo takes it away, the chat says what to tell the AI to fill it; publishing waits until the placeholders are filled

## Components (2026-12-01)
- [x] Public component registry for other builders: Ethiopian date, pay by transfer, order on Telegram (shadcn format, /en/components)
- [x] Section registry inside the site template (one place per section): `templates/site/src/sections/registry.ts`
- [x] Tap-to-add blocks in the builder (no AI cost): "Add a section" gallery, 13 blocks
- [x] Static home page without React for signed-out visitors (script-light /en and /am, `lib/landing/lite`)

## Live sites: static and dynamic (2026-12-01)
Strategy "Bake, Overlay, Act": `docs/research/static-dynamic-2026-12.md`.
- [x] Availability: owner marks menu and product items sold out (dashboard and Telegram); sites show it within a minute without a rebuild (`/info` overlay); the basket refuses sold-out items. Business info → “Sold out” (one switch per priced item of the published version, en/am, optimistic, a failed save shown in its row; a mark stays until switched back), `/soldout 2 5` and `/soldout back 2` in the bot (any plan), `soldOut` keys in `/info`, “Sold out” (real text) over the price with Add turned off and the item taken out of the basket with a short note (no layout shift), basket order copies flag items that were sold out by the owner's own names (`sold_out`), marks pruned on publish (migration 0029). Review fixes (2026-12-01): every unused section component, unused icons and the sold-out code on sites without prices are left out of each build (site JS default 95,074 → 84,455 B, café + posts + pay 101,022 → 96,554 B)
- [ ] Orders v2: orders table, total recomputed on the server from the published catalog, order number and secret link, statuses (placed, payment claimed, confirmed, ready, delivered, cancelled), customer adds the transfer's transaction ID, owner confirms in the dashboard and Telegram
- [ ] Order tracking page on sites (order link)
- [ ] Live file at the edge (per-site `live.json`, stale-while-revalidate) and a faster content-only republish
- [ ] Bookings with open times (weekly hours, slot length, capacity, owner confirms)
- [ ] Reviews with owner approval, baked in on the next publish

## Code layer (2026-12-01)
Site layers: components → AI composition → custom code → export (`docs/ARCHITECTURE.md`, "Site layers").
- [x] Custom code sections (pilot): `custom` section type with code in `src/custom/<id>.tsx`, the `src/custom-api.ts` API, static checks (`scripts/custom-check.ts`), the `write_custom_section` tool (3 tries, standard fallback), per-try logging (`custom_section_attempts`), admins and `CUSTOM_SECTIONS_USERS` only, `scripts/custom-sections.mts` report. Eval: 15/15 built, 73% first try, ~$0.06 per section (`evals/RESULTS.md`)
- [x] Human check before publish: an admin approves each special section's exact code and content (Admin → Special sections, en/am preview, code, audit); any change needs a new approval; owners see "waiting for a quick check". **Migration 0032 (`custom_section_reviews`) must be applied before deploying.**
- [ ] Code export on a higher plan (later)
- Follow-ups for the pilot:
  - `AddToOrder` was removed from the custom API (2026-12-01): orders accept only item keys from the published catalogue. A special section that sells would need catalogue item keys; add that only with a decision.
  - When a special section's code fails in a visitor's browser, the fallback shows, but nobody is told: send `{ sectionId, message }` on the visits beacon and raise a dashboard notice for the owner (i18n).
  - The salon template's home page has a hydration mismatch (React #418) that predates this slice; find and fix it.
  - Time: up to 3 tries of model + sandbox build (about 25–65 s each) inside the builder's 300 s request; on Vercel a slow sandbox could hit it. Measure in the pilot; if needed run the tool as a background job.
  - Admin view of `scripts/custom-sections.mts` (Admin → Analytics) once the pilot has data.
  - Customer sites (pre-existing, found in the performance review of this slice): Amharic pages show CLS 0.171 on slow 3G (over the 0.05 budget; most likely the Ethiopic font arriving late) and Lighthouse mobile LCP 2.2–2.7 s against the 2.0 s budget. Measure and fix in the template, not in special sections.
  - Human check: the owner isn't told when an admin decides (they press Publish again); send the decision by email/Telegram like payments. Previews show no photos or fonts (the frame loads nothing); show the owner's photos from storage if admins need them. The admin's note on a rejection stays in the audit log; show it to the owner if useful.
  - Owners change or remove a custom section only by asking the AI; staff see its code read-only in Admin → Sites (the code view shows every saved file).

## Later (postponed by the founder)
- [ ] Chapa: `PaymentProvider` implementation (sandbox) + Chapa button in templates

## Follow-ups
- Sold out (2026-12-01): live sites need one more publish to get item keys and the sold-out overlay (their `/info` answer carries `soldOut` already; old pages ignore it). Migration 0029 (`sold_out_items`) must be applied in production before deploying. The basket reads availability once per page load: an item marked sold out while a visitor is choosing is only flagged on the dashboard copy of the order, not refused (orders v2 recomputes and refuses on the server). Up to ~90 s in the worst case (one minute per-server cache on other servers, plus the browser's 30 s cache on reload); the owner copy says “in a minute or two”. Marks never reset by themselves: an optional reset at midnight (Addis time) is a possible follow-up if owners forget to switch items back. Renaming an item without an `id` changes its key, so its mark drops (TEMPLATE.md asks the agent to keep an `id` when renaming a sold-out item). The Amharic strings (dashboard card, bot, template "አልቋል") need the native-speaker review. The bot uses numbered text commands that set rather than flip (`/soldout 2 5` sold out, `/soldout back 2` on sale) and names every item it changed; a number read from an older list can still name a different item after a republish (no snapshot of the listed version is kept). Inline buttons need `callback_query` on the webhook and are a possible follow-up.
- Script-light home page (2026-12-01): its script has no error reporting (Sentry runs only in React bundles); errors go to the console. The hero's demo plays the same build, but two small differences remain: after a business is picked under reduced motion the React page briefly re-renders its finished state, the light page just shows it; the light page sets the next business's first phone picture eager rather than lazy. Other public pages (pricing, templates, guide, privacy) could get the same treatment if their TBT matters; the transformer is generic, each page needs its client parts in the script. Keep `components/landing/*` client logic and `lib/landing/lite/client` in step: a new interactive part on the landing page needs both (the e2e suite runs on the light page).
- Versions: one-tap looks and blocks store a full copy each (40 free rebuilds an hour, shared). Prune old free-edit versions (keep the last N per project) before storage grows.
- Detail pages, still open: photos-first layout for rooms and products, facts as icon rows, an amenities checklist.
- Customer sites' LCP on phones: loading the site script after load + idle was measured properly on 2026-11-30 (café, Lighthouse mobile, 3 runs each) and made LCP worse (en 1.75 → 1.9 s, am 1.85 → 2.2 s); not shipped. The café is already at 1.7-1.9 s. Next idea if needed: a tighter Ethiopic font subset for Amharic pages.
- Builder page first-load JS: 204.7 KB of the 200 KiB budget (204,800 B) since 2026-11-30, only 143 B to spare. Parts not on screen at first load on demand (looks picker, Publish dialog extras, build timeline and placeholder with an idle preload, template setup, language choice, CV card, ready card, menu switches). Anything new on the builder's first screen needs room made first.
- /am landing TBT (2026-11-30): sections now hydrate in pieces and the marquee copy is added late (−32% TBT locally). If CI still flakes: the hero stage (324 elements, the biggest client part) is next.
- Café with posts and pay is at 99.5 KB of the 100 KB site JS budget: the next café feature needs room made first.
- Own domains on the server host (owner-proven TXT record, Caddy on-demand certificates) so the new own-address guide leads somewhere on every host.
- Public pages' LCP on phones (Lighthouse mobile, 2026-11-19): /en/guide 3.24 s, /en/pricing 3.2 s, /en/showcase 2.8 s, above the 2.5 s budget. Most of it is a site-wide render delay: the Ethiopic font (81 KB) is preloaded on English pages too (`lib/fonts.ts`); without it /en/guide measures 2.64 s. Consider preloading it on Amharic pages only (QUALITY.md says so) and checking the heading-font swap.
- Guide (2026-11-19): the Amharic guide text and the Amharic video captions (`lib/i18n/messages/guide-am.ts`, `public/guide/*-am.vtt`) need the native-speaker review; the screenshots and burned-in captions stay English (the page says so). Re-run `scripts/guide-assets.mts` after editing captions or titles. Re-shoot the screenshots and video when the builder or dashboard changes noticeably.
- Guide reviews (2026-11-19), fixed before merge: poster preloaded at high priority and every screenshot lazy (LCP), Amharic captions on by default on `/am/guide`, 44 px FAQ links, punctuation and units through i18n (`quoted`, `tipLabel`, `stepsFor`, `video.size`), ✓/✗ hidden from screen readers, unused keys removed. Left for later: phone LCP is 3.3 s (budget 2.5 s), the same site-wide font and JS cause as `/templates` above; a 960 or 1080 px screenshot width (laptops fetch the 1440 px file) and a 780 px phone width; cover the payout numbers with a solid box instead of a blur in the screenshots and video (`scripts/guide-assets.mts`); plainer wording than “the AI”; a message when the video fails to load.
- Questions (2026-11-19): a clarifying question as a site's very first message still uses that month's free first build (the free build is claimed before the AI runs). Release the claim when the first run only answered, if owners hit the monthly limit this way. The new Amharic strings (form_invalid, tlSlow, replyChanged, replyMissing, usedNoneOne) need the native-speaker review.
- Forms (2026-11-19): **sites published before this fix with a form that has a label above it (`eyebrow`) went live without their form registered; their visitors see “Something went wrong” and owners get no bookings. They need one more publish.** List them (read only) with `DATABASE_URL=… node --experimental-strip-types scripts/forms-check.mts` (prints `slug<TAB>missing form ids`), then ask those owners to publish again or republish for them. **Run it right after this merge deploys: 2 live sites are known to have dropped forms.** It also lists sites whose saved definitions no longer parse.
- First-build preview (2026-11-18): e2e runs on the in-memory sandbox, whose preview is `about:blank`, so the reveal is checked on that frame; check the fade on a real Vercel Sandbox preview after deploy. The Amharic placeholder strings need the native-speaker review.
- Growth (2026-11-18): claw back an invite thank-you when refunds or payment reversals are built (the reward is a `referral` ledger row per owner, ref `referral:<invited id>`, easy to reverse).
- Growth (2026-11-18): the Amharic sector page copy (`lib/landing/sectors.ts`) and the growth strings need a native-speaker review before launch.
- Growth (2026-11-18): the slice's design, performance and security reviews were done by the coordinator's reviewers (findings fixed); this session could not start the `.claude/agents` reviewers itself.
- Growth (2026-11-18): sites published before the showcase need one more publish to get a showcase card (name and photo come only from a publish).
- Builder polish (2026-11-17): paid edits keep the US$0.15-per-change cap and decide on another turn at the expected (cache-read) price, so a cache miss there can overshoot by about one turn (paid by the owner's change); a cold-cache edit pays about US$0.19 to write the system prompt to the cache (since 2026-11-19 not counted against the cap: it stopped cold edits after one turn), so measure cold edits next (`EVAL_ONLY=en-cafe npm run evals` after 5 idle minutes).
- The sidebar's Upgrade link at 0 still goes to the Plan page (the dialog needs prices and the offer on every signed-in page; not worth the extra reads for now).
- Manifest screenshots (Chrome's richer install sheet) not added: they need real app pictures without personal data.
- Credits and discounts (2026-11-16): the Amharic for request sizes, the bigger-change question, the history and the discount screens needs the native-speaker review. A stricter daily limit for requests stopped at their cost cap was considered and not built (they are no longer refunded). Measure Haiku sizing against real requests (cost is logged as "size"); the 2 s timeout falls back to the word list. The landing page's feature card still shows the plain Starter price (not the launch offer). The design, performance and security review agents could not be run from this session (no sub-agent tool); a self-review was done instead.
- Performance: phone LCP on `/templates` and template pages is ~3.5 s (budget 2.5 s), same as before template pages v2. Causes are site-wide: ~170 KB shared JS, the Ethiopic font preloaded on English pages, three Latin fonts, lazy pictures inside Chrome's load distance. Needs its own slice (2026-11-16).
- Set `PUBLISH_BASE_DOMAIN` in production once the customer-site domain exists; until then the template browser frame shows an empty address bar (never a guessed address).
- e2e: `billing.spec.ts` "a pricing Choose button keeps the yearly choice through sign-in" failed once on the phone project in a full run (2026-11-16) and passed 6 of 6 alone; probably the same first-render timing as the menu helper fixed that day.
- e2e: `safety.spec.ts` "someone reports a live site and an admin takes it down" failed once on desktop in a full run (2026-11-16, the report's thank-you status never appeared) and passed 12 of 12 alone; watch for it under load.
- e2e: `builder.spec.ts` "dark mode: chosen in the account menu…" on the phone project times out opening the account menu about one run in five, on `main` too (2026-11-16); passes on retry. Not yet traced.
- e2e: `safety.spec.ts` (report a site, admin takes it down) fails about one full-suite run in five on the phone project and never on its own (12 of 12 passes alone). It looks like timing under load in the report form's focus step; not yet traced.
- e2e: `credits.spec.ts` "discount code: an admin makes one…" failed once on desktop in a full run (2026-11-16) and then passed 32 of 32 (alone, repeated, and in a second full run); probably another admin test saving settings at the same moment. Watch for it.
- e2e: `upgrade.spec.ts` "a Starter owner at 0 is offered 30 more changes first" timed out once on the phone project in a full run (2026-11-17) and passed 24 of 24 alone; watch for it under load.
- e2e: `billing.spec.ts` "an owner sends a payment and an admin approves it" failed once on the phone project in a full run (2026-11-17) at the axe check (a serious violation on /en/billing; the details were overwritten before they could be read) and passed in the two other full runs. Trace it: run the phone project with the axe output kept. Note: repeating this test many times in parallel trips the sign-in code limit (expected).
- Site dashboard v2 follow-ups (2026-11-16): a weekly Telegram summary (visitors, messages, waiting); holiday hours (dates closed ahead of time); per-message notes; the visits route reads the site row once per view (cache `publicSite` for a minute per instance if traffic grows); the Amharic of the new dashboard strings (`lib/i18n/messages/dashboard-am.ts`) and the day names sent to sites need the native-speaker review. Sites published before 2026-11-16 count visitors and show business info only after one more publish (the dashboard says so). On Cloudflare, the sites Worker could inject the info same-origin into the page (no extra request, no runtime re-render at all); the public site cache is per server instance (a shared Redis copy would make invalidation instant everywhere); Vercel-hosted sites still swap to the resting page after the runtime check.
- The Answers tab still reads 200 full answers and each form one after another; a `formHeadings` query would make it and the overview lighter (performance review).
- Every signed-in page shows its main content after about 3 s on a slow phone (budget 2.5 s): the largest shared script takes about 400 ms to start; not caused by one page (performance review).
- Photo thumbnails in the builder and dashboard load the full stored photo; a small thumbnail size from the assets API would save data (performance review).
- Landing page, from the reviews: the sign-in page could say that the typed description is kept; AVIF and an Ethiopic font preload on `/am` are not done (budgets are met without them).
- Re-run `node scripts/showcase-shots.mjs` and `node scripts/template-sections.mjs` after changing the site template or a preset, so the landing page's pictures and the template previews stay true.
- Template pages v2 Amharic (2026-11-16) needs a native-speaker review: category names, "Designed for" lists and highlight wording in `lib/landing/template-info.ts`, and the new strings under `landing.gallery.categories` and `landing.templatePreview` in `lib/i18n/messages/am.ts`.
- Re-run `node scripts/template-demos.mjs`, `node scripts/template-sections.mjs` (cards) and `node scripts/showcase-shots.mjs` after changing the site template or a preset, so the live demos, cards and landing pictures stay true.
- The new builder and landing strings in Amharic (start box, ideas, suggestions, photos, gallery, numbers) need the same native-speaker review.
- Amharic in the 14 templates (`templates/site/presets/`, sources in `scripts/presets/`) was rewritten on 2026-11-16 and needs a native-speaker review; the church and mosque wording should be read by members of those communities.
- Sample photos: a few niches have little that is truly Ethiopian (hotel rooms, mosque interiors, real-estate interiors, a habesha wedding). Commissioned or licensed Ethiopian photos would lift them. Add photos with `node scripts/stock-photos.mjs <folder>`.
- Generated-site speed after the photo templates (performance review, 2026-11-16): before the smaller photo sizes, Lighthouse LCP on slow 4G was 2.2 to 3.4 s on photo-heavy home pages against the 2.0 s target. The 480 px sizes cut first-load photo bytes by more than half, but Lighthouse was not run again: re-measure hotel, tours, cafe and shop. If still over, load card and gallery photos only when scrolled near, and stop bundling the whole `site.json` into the script (JS is at 93 to 98 KB of the 100 KB budget).
- The photo library (12 MB) is traced into every route's function through the `"/**"` key in `next.config.ts`; scope it to the routes that build and publish.
- The builder landing page measured LCP 3.4 to 3.75 s in one run on a loaded machine during the review (budget 2.5 s); not compared with `main`. Check the Lighthouse CI result after this merge.
- Generated sites' script is 95.9 KB gzip of the 100 KB budget; Lighthouse's simulated LCP still adds the script's download (2.0 to 2.6 s on photo-heavy home pages, against 1.7 to 2.0 s measured on a throttled phone). Next step: hydrate only the interactive parts (display-only sections such as drawings, icons and cards are about 28 KB gzip), or a decision to move the template to Preact (react-dom is about 63 KB gzip).
- Full-screen chapter photos (`voyage`, `grand`) sit inside Chrome's lazy-load distance and are fetched with the hero; LCP on the voyage home page was 1.98 to 3.49 s (median ~2.05 s) against 2.0 s, and 1.8 to 1.9 s without those fetches. Fix: a near-only loader for `hero-later` photos (one shared IntersectionObserver, `<noscript>` fallback). The same grand drift is frozen by `overflow: hidden` (use `clip`, as voyage does). The Danakil chapter photo needs a 1600 px file (2026-11-20).
- Amharic pages of generated sites: LCP 2.0 to 2.1 s (budget 2.0 s) because the Ethiopic core font preload is 80.6 KB; subset it at build time to the characters the site uses. The shared clip-path photo wipe repaints while it runs; an overlay moved with `scale`/`translate` would run on the compositor (2026-11-20).
- Generated-site speed after slice 2 of the art directions (performance review, 2026-11-19): Amharic home pages of gym, studio and training sit on the 2.0 s LCP line (1.94 to 2.10 s, devtools throttling; the same as slice 1). Next levers, best first: subset the 79 KB Ge'ez font per site at build time; ship only the site's own art direction's CSS (every site now carries all twelve, about 3 KB gzip of render-blocking CSS); a 160 px photo size for menu thumbnails (bakery wastes about 31 KB) and a 320 px one for prints; the `.wipe` reveal animates `clip-path` (not composited). The week timetable's day reveal never runs on phones (its scroll timeline is the sideways grid); harmless, days stay visible.
- The Amharic of the five slice-2 starters (bakery, studio, training, pharmacy, gym) and their gallery strings needs the native-speaker review.
- Amharic in the motion-kit additions (tabs, giving boxes, ribbons, announcements, prayer and service times, stamps) needs the native-speaker review with the rest of the templates.
- Generated-site LCP (performance review, 2026-11-20): with compressed files, Lighthouse slow 4G gives 2.1 to 2.4 s on both hotel and resort (budget 2.0 s); about 1.7 s is render delay from the blocking stylesheet and fonts. Next steps: inline the first screen's CSS and load the rest without blocking, and split every art direction into its own file the way `grand.css` is (about 4 to 5 KB gzip less blocking CSS per site). Lighthouse CI must serve files compressed or it reports about 3.9 s.
- Resort photos are heavier than the hotel's (hero 480 px 28 KB vs 16 KB, about photo 34 KB): re-encode those stock files or pick lighter ones when real luxury-hotel photos are added to the library.
- Form `number` fields have no minimum or maximum: a booking can ask for 0, -3 or 999999999 guests (`lib/cloud/forms.ts` checks the format only). Add optional `min`/`max` to `formFieldSchema`, render them, enforce them in `checkSubmission`, and set 1 to 20 on booking guest fields (security review, 2026-11-20).
- Amharic in the `voyage` template (`scripts/presets/voyage.mjs`, 2026-11-20) and its gallery strings (`voyage` style name "ታሪክ ተራኪ") needs the same native-speaker review.
- Amharic in the `estate` template (`scripts/presets/estate.mjs`, 2026-11-20) and its gallery strings (`estate` style name "መጽሔት") needs the same native-speaker review.
- Amharic in the `folio` template (`scripts/presets/folio.mjs`, 2026-11-20) and its gallery strings (`folio` style name "ማስታወሻ ደብተር") needs the same native-speaker review.
- Amharic in the `dining` template (`scripts/presets/dining.mjs`, 2026-11-20) and its gallery strings (`noir` style name "የሻማ ብርሃን") needs the same native-speaker review.
- A page whose first section is a cards grid (no hero) loads its first card photo lazily, though it is the largest paint (architect /projects, LCP 2.0 s): give that photo priority like a hero (performance review, 2026-11-20).
- Amharic in the `architect` template (`scripts/presets/architect.mjs`, 2026-11-20) and its gallery strings (`drafting` style name "የሥነ ሕንፃ") needs the same native-speaker review.
- Newsletter forms (boutique, 2026-11-20) store the address and notify the owner; there is no double opt-in yet, so a visitor can enter someone else's address. Add a confirmation email before owners send to these lists.
- Demo sites carry the placeholder phone (`+251 911 000 000`) and Telegram (`yourbusiness`) in their call buttons and structured data; a demo visitor who taps them could reach a stranger. Consider leaving them out of demo builds.
- Amharic in the `boutique` template (`scripts/presets/boutique.mjs`, 2026-11-20) and its gallery strings (`monochrome` style name "ጥቁርና ነጭ") needs the same native-speaker review.
- Amharic in the `software` template (`scripts/presets/software.mjs`, 2026-11-20) and its gallery strings (`precise` style name "ጥርት ያለ") needs the same native-speaker review.
- Amharic in the `agency` template (`scripts/presets/agency.mjs`, 2026-11-20) and its gallery strings (`avant` style name "ሙከራዊ") needs the same native-speaker review.
- Amharic in the `resort` template (`scripts/presets/resort.mjs`, 2026-11-20) and its gallery strings (`resort` in `lib/landing/template-info.ts`, `grand` style name "ግርማ ያለው") needs the same native-speaker review.
- Template ideas from the writers, not built: a "from" note on service prices, an action on services and menu sections, a focal point for cropped photos, an included/not-included list for tours.
- Amharic quality of generated sites needs a native-speaker review (eval outputs in `evals/.runs/`); target ≥ 90%.

- Feedback (2026-11-17): no Telegram message to the founder for new feedback: there is no way yet to message admins on Telegram (payments reach admins by email only; Telegram links are per owner). Add an admin Telegram link (or reuse the payment email to `ADMIN_EMAILS`) and call it from `POST /api/feedback`. **The Amharic in `lib/i18n/messages/feedback-am.ts` needs the native-speaker review** (all owner and admin feedback strings, drafted by the build agent). Screenshots and thumbnails live in Postgres (verified owners only, 20 MB per owner, cleared after 90 days by the daily cron); move them and payment receipts to R2 behind `StorageProvider` when volume grows. Review fixes (security, performance, design) are done. The design, performance and security review agents could not be run from this session (no sub-agent tool); a self-review was done instead.

## Notes for deployment
- **Live:** https://gojoline.afridea.et (until the founder's own domain; `gojoline.vercel.app` also works). Vercel project `gojoline`, functions in `fra1`, linked to GitHub on 2026-11-15 (pushes to `main` deploy to production). `gojoline.vercel.app` redirects (308) to `gojoline.afridea.et`; the Telegram webhook points at the new domain. Uptime: Sentry monitor on `/api/health` every 5 minutes.
- Production env set on Vercel (2026-11-15): `DATABASE_URL` (Neon, pooled), `UPSTASH_REDIS_REST_URL`/`_TOKEN` (new free Upstash database `gojoline`, Frankfurt), `SAYSITE_ANTHROPIC_API_KEY`, `VERCEL_TOKEN`/`_TEAM_ID`/`_PROJECT_ID`, `SANDBOX_SNAPSHOT_ID`, `CSP_FRAME_ORIGINS`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET` (generated), `BETTER_AUTH_SECRET` (generated), `BETTER_AUTH_URL`, `NEXT_PUBLIC_APP_URL`, `SENTRY_DSN`, `AGENT_MODEL`. Telegram webhook registered to `/api/telegram/webhook`.
- Email sign-in (Resend) and Google sign-in are set. Still unset (features stay off until added): SMS gateway, `PAYMENT_*`, `ADMIN_EMAILS`/`ADMIN_PHONES`, R2/Cloudflare, Chapa.
- Sentry: project `gojoline` in the founder's Sentry organization. Set `SENTRY_DSN=https://28282cb223995ae0d77745325c298faf@o4512429782990848.ingest.us.sentry.io/4512432933371904` (a DSN is a public client key). Server errors only; no browser SDK.
- Production rate limits need `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`; without them the waitlist refuses submissions on Vercel (fails closed by design).
- Database: Neon project `gojoline` (purple-brook-23584048, Frankfurt), database `gojoline`, migration `0000_init` applied. Set `DATABASE_URL` in the Vercel project (pooled connection string from the Neon console). Without it, dev and e2e use memory stores.
- Production needs `BETTER_AUTH_SECRET` (32+ chars) and `BETTER_AUTH_URL`.
- Builder needs `SAYSITE_ANTHROPIC_API_KEY`, `VERCEL_TOKEN`, `VERCEL_TEAM_ID`, `VERCEL_PROJECT_ID`, `SANDBOX_SNAPSHOT_ID` and `CSP_FRAME_ORIGINS=https://*.vercel.run`.

- Telegram: set `TELEGRAM_WEBHOOK_SECRET` (16+ random characters) in the app's env, then once per deployment URL run `APP_URL=https://<app> node --experimental-strip-types scripts/telegram-webhook.mts`. Until then the bot doesn't receive messages (linking, bot edits); answers still reach the dashboard.

## Admin analytics (2026-11-20)
- [x] Admin → Analytics: daily, weekly and monthly activity (sign-ups, websites started and published, AI changes, visits, leads, link clicks, payments, revenue, AI cost, feedback), change vs the previous period, charts, funnel, clicks by link and page, templates and sources; privacy-friendly click counting (`/api/track`, counts only); en/am; unit and e2e tests; design and security reviews fixed

## Blocked (needs the founder)
- **Photos for new templates (2026-11-20, partly unblocked):** the founder allowed `images.unsplash.com` and `images.pexels.com`, so photos can now be downloaded (the art gallery starter uses 12). The photo pages (`www.pexels.com`, `unsplash.com`) are still blocked, so searching and reading a photographer's name happen through web search; allow those too to record names. Fine dining and architecture would still look better with their own photos.
- **Server workspaces, hardening left from the 2026-11-20 security review:** (1) previews on a separate registrable domain (needs a domain the founder owns; today they are under `gojoline.afridea.et`, mitigated by the pass, the host-only session cookie and `frame-ancestors`); (2) a wildcard preview certificate by DNS-01 (needs a Cloudflare DNS token) so preview names stop appearing in Certificate Transparency logs and `/ask` goes away; (3) gVisor (`runsc`) or userns-remap for the workspaces, and a disk quota per workspace; (4) check on the server that a workspace can't reach the host's gateway or resolve outside names (`docker run --rm --network gojoline-previews gojoline-sandbox node -e ...`); (5) reject Tailwind `@plugin`/`@config`/`@source`/`@import` in AI-written styles.css; (6) if deploys hit memory limits, set `SANDBOX_MAX_RUNNING` to 1.
- **Live on the AWS server since 2026-11-19** (`deploy/server/`, Elastic IP 3.66.202.79, DNS-only A record). AI builds run on the server too (2026-11-20: Docker workspaces through `deploy/server/runner`, previews at `*.preview.gojoline.afridea.et`); the founder adds that DNS record and runs `setup.sh` once. Publishing runs on the server too (2026-11-27, below).
- **Hosting note (2026-11-30):** new customer sites publish to Cloudflare (`*.afridea.et`, 6 live); 2 old sites are still on Vercel (paused, showing 402) and move to Cloudflare on their owner's next publish.
- **Customer sites on the server (built 2026-11-27, `build/server-publish`, waiting for the founder):** sites publish to `https://<name>.afridea.et` from the server (Caddy + the `gojoline-sites` volume). Founder, once it is on `main` (exact steps in `deploy/server/README.md`, 8c): (1) Cloudflare DNS for afridea.et: **A `*` → 3.66.202.79, DNS only** (edit the `*` record if one exists; named records keep working). (2) In the server's `.env`: `PUBLISH_PROVIDER=server` and `PUBLISH_BASE_DOMAIN=afridea.et`. (3) `sudo gojoline-update --force`. (4) `scripts/republish-all.mts --dry-run`, then without it: every live site on Vercel is published again from its live version and gets its new address. (5) **After 2026-12-19:** the same script with `--forward-old`, so the old `gojo-*.vercel.app` links forward to the new addresses (needs `VERCEL_TOKEN`/`VERCEL_TEAM_ID` in `.env`). Until then old links show Vercel's error; owners can share the new address from their dashboard.
- **Owners' own domains on the server host: not yet.** `ServerPublishProvider.addDomain` answers `domains_unavailable` ("failed" in the dashboard). Domains connected on Vercel (e.g. `lalibelaskylodge.afridea.et`) stay on Vercel and work again after 2026-12-19, or the founder points them here once this exists. Plan: an owner-proven TXT record like Cloudflare's, a `hosts/<domain>` map on the volume, Caddy on-demand certificates checked against it.
- **Certificates for many sites:** Let's Encrypt allows 50 new certificates a week per registered domain (afridea.et, shared with previews). Past ~40 live sites, switch to one wildcard certificate by DNS-01 (a Cloudflare DNS-edit token, free, and the Caddy Cloudflare DNS module).
- **Vercel paused (2026-11-19, Hobby CPU limit, until 2026-12-19):** the app can run on an AWS server instead; the founder follows `deploy/server/README.md` (server, deploy key, `.env`, DNS to the server's Elastic IP, budget that stops the server when the credit ends). Until AI builds move off Vercel Sandbox, building and changing sites doesn't work there. Customer sites: do the Cloudflare setup below so they leave Vercel too.
- **Feedback in production:** apply migration 0017 (`feedback` table with its indexes, additive) before the merge deploys. Screenshot retention runs in the existing `/api/cron/visits` cron, which needs `CRON_SECRET` (already listed above).
- **Site dashboard v2 in production:** set `CRON_SECRET` in Vercel (the daily visit rollup refuses without it; the dashboard's on-read top-up still keeps the last 3 days). Apply migration 0016 before the merge deploys. Redeploy the sites Worker (`scripts/cloudflare-setup.mjs`) so a resting site's pages show the resting page at the host too (until then the live site shows it itself, after loading).
- **Agent evals after the template guide changes (2026-11-15 and 2026-11-16):** `TEMPLATE.md` now teaches the agent `image.art`, `faq`, `cta`, and since 2026-11-16 sample photos, site styles, picture cards, stats, steps, schedules and the section order per kind of business. The guide is about three times longer, so cost per site will have changed. The eval run costs real money and was not run in this session (not permitted). Run `EVAL_ONLY=en-cafe,am-clinic npm run evals` (about $0.30) or the full set, and record the result in `evals/RESULTS.md`.
- **SMS sign-in:** needs a gateway for Ethiopian numbers (e.g. AfroMessage); until then phone users are asked to use email or Google.
- Vercel Sandbox snapshot storage: the 47 automatic snapshots left on 2026-11-14 (15.85 GB, never reused; they had put Functions Storage at 16.5 GB of the Hobby 10 GB) were deleted on 2026-11-16 at the founder's request. Kept: the base snapshot `snap_MBgmV…` (every sandbox starts from it: never delete it) and the older manual `snap_AwzZk…`. The code creates no snapshots per sandbox (`persistent: false`).
- Eval targets: build success (100%), cost per first site (median $0.089) and cost per edit (median $0.0295, 2026-11-15) are met. Still open: the Amharic quality score, which needs a native-speaker review of `evals/.runs/`.
- Legal review: `/[lang]/privacy` and `/[lang]/terms` are drafts written from what the product does (`lib/i18n/messages/legal.ts`, EN + AM, marked as drafts on the page). A lawyer should review them, and the founder should add the legal entity name and a contact address.
- Takedown policy and terms: the report page and takedown flow work, but the rules sites must follow (acceptable use) need the founder's and a lawyer's wording before launch (Slice 8 terms page).
- Payment details and prices: sign in as an admin (`ADMIN_EMAILS` is set to the founder's Vercel account email) and fill in Admin → Settings (Telebirr number, CBE account, account name, prices). Until then the Plan page says payments are coming soon.
- Vercel plan: Hobby allows 10 sandboxes at a time (each owner editing uses one for up to 15 minutes). For more than ~10 owners editing at once, the team needs Vercel Pro. Plan changes are the founder's decision.
- **Cloudflare publishing (built 2026-11-16, waiting for the founder):** the code publishes to `https://<name>.afridea.et` as soon as these exist. Founder, in the Cloudflare dashboard: (1) R2 Object Storage → enable (it may ask for a card; the free tier is 10 GB). (2) R2 → Manage API tokens → an **Object Read & Write** token for the `gojoline` bucket only (gives `R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY`). (3) My Profile → API Tokens → a **setup token** (Account · Workers Scripts · Edit, Account · Workers R2 Storage · Edit, Zone · Workers Routes · Edit, Zone · DNS · Edit, zone afridea.et) kept on your own machine as `CLOUDFLARE_API_TOKEN`, never in Vercel. (4) A second **app token** with only Zone · SSL and Certificates · Edit on afridea.et, as `CLOUDFLARE_SAAS_TOKEN`. In Vercel set `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET=gojoline`, `CLOUDFLARE_SAAS_TOKEN`, `CLOUDFLARE_ZONE_ID` and `PUBLISH_BASE_DOMAIN=afridea.et`. Then on your machine: `node scripts/cloudflare-setup.mjs` (dry run, with `VERCEL_TOKEN`/`VERCEL_TEAM_ID` so every Vercel name under afridea.et is kept), check the plan, then `--apply`. For customers' own domains also enable SSL/TLS → Custom Hostnames. Re-run the script after adding DNS records to afridea.et. Until all this, sites publish to `https://gojo-<name>.vercel.app`.
- **Live sites on Vercel (gojo-abeni and others):** they move to the server with `scripts/republish-all.mts` (or on their owner's next publish); the old address forwards after 2026-12-19 (`--forward-old`). A domain connected on Vercel must be connected again after the move. `gojo-itest-starter` is a test leftover the founder can delete.
- **Separate domain for customer sites (e.g. `gojoline.site`) before the public beta** (security review 2026-11-16): sites on afridea.et share the parent domain with the app and the founder's email, so one phishing site can get all of afridea.et flagged, and sites count as "same site" for the app (the app's Origin checks are then the only CSRF layer; keep every mutating route behind `guardBuilder`/`ownerRoute`/`sameOrigin`). Ideally also add it to the Public Suffix List. Then change `PUBLISH_BASE_DOMAIN`, run the setup script for the new zone, and set `DATA_API_ORIGIN` to a host that isn't the app's.
- A domain claim made while a site was on Vercel (`gojo-*` project ID) can't be released as stale through Cloudflare; the owner removes it from the dashboard instead.
