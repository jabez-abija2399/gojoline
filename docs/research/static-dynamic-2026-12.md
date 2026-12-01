# Static and dynamic sites: strategy (2026-12-01)

The founder asked for sites that are both static and dynamic, and for deep research into the best way to build that. This is the research and the plan. Decision: `docs/DECISIONS.md` (2026-12-01, "Bake, Overlay, Act"). Steps: `docs/ROADMAP.md` ("Live sites").

## Where we are

A Gojoline site is one `site.json` (typed in `templates/site/src/lib/types.ts`), prerendered to static HTML and served as files (Caddy on our server, or R2 + a Worker). Three things already happen at runtime:

- `GET /api/public/sites/:id/info` (business details, banner, offline switch; `private, max-age=60`), read by `templates/site/src/lib/live.ts`.
- `POST .../visits` (beacon) and `POST .../forms/:key` (forms, site key, Origin check, rate limits).
- The basket sends the order to the owner's Telegram or WhatsApp and stores a copy as a `web-order` form submission.

Gaps: no orders table or order status, the order total is whatever the browser sent, no availability ("sold out"), no bookings with slots, no order tracking, every content edit is a full sandbox rebuild and full upload. `docs/ARCHITECTURE.md` still describes `/lists` and `/uploads` routes and `list_items`/`uploads` tables that don't exist; they are removed from it in the same change as this note.

## What the best builders do

| Builder | Visitors get | Dynamic parts | How an edit reaches the site |
|---|---|---|---|
| Lovable | React + Vite app, server-rendered (TanStack Start) since May 2026 | Supabase (database, auth, storage) | Data live; code needs a redeploy |
| Bolt.new | Static front end, or Node for server parts | Bolt Cloud (database, auth, functions) | Data live; code needs a redeploy |
| v0 | Next.js on Vercel (static/ISR/SSR per route) | Bring your own (often Supabase) | ISR and on-demand revalidation |
| Framer | Prerendered, CDN-cached | Forms, code components in the browser | On publish |
| Webflow | Static HTML; CMS pages cached up to 24 h | Ecommerce collections. Logic shut down June 2025, User Accounts end January 2026 | Publish clears the cache |
| Wix | Server-rendered then CDN-cached; pages with custom code not cached | Velo code, Wix Data, Stores | Publish or cache invalidation |
| Shopify | Server-rendered Liquid with edge caching; Hydrogen caches per query | Cart, checkout, accounts (never cached) | Short TTL or purge |
| Durable, Hostinger | Hosted sites | Bookings with availability, simple shop | Live from the editor |
| Carrd | Static | Forms to email or webhook | On publish |

What this shows:

- Nearly every builder serves cached HTML. The difference is how quickly the cache is refreshed.
- Fast-changing things (stock, cart, checkout, bookings) are always separate: short cache, no shared cache, or fetched in the browser.
- The AI app builders give every site a whole database and server code. That suits apps, not a small shop on a slow phone. Webflow dropping Logic and visitor accounts shows how costly general workflows and logins are to run.

Sources: lovable.dev/faq/deployment/architecture, support.bolt.new/cloud/bolt-cloud, nextjs.org/docs/app/api-reference/functions/revalidateTag, framer.com/help/articles/guide-to-framer-hosting-infrastructure, webflow.com/updates/deprecating-logic-and-user-accounts, dev.wix.com/docs/develop-websites/articles/best-practices/caching/about-page-caching, shopify.dev/docs/storefronts/headless/hydrogen/caching, durable.com/blog/introducing-bookings, hostinger.com/changelog/agentic-ai-builder-now-supports-appointment-based-businesses.

## Patterns compared

| Pattern | Slow 3G | Cost at thousands of sites | Isolation | AI can generate it reliably |
|---|---|---|---|---|
| Static HTML, rebuilt on edit (today) | Best | ~0 | Strong | Easiest |
| Static + small JSON fetched in the browser (`/info` today) | Good if small and the page shows baked values first | Grows with page views unless cached | Good (site key, limits) | Easy if the template owns the code |
| Static + a per-site live file, cached with stale-while-revalidate | Same | ~0 per view; work only when the owner changes something | Strong | Easy |
| ISR / server rendering (Next.js) | Good after the first render | A runtime per request | Shared runtime | Harder |
| Edge functions + KV/D1 | Good, but code runs per request | Worker requests count on every page | Per-tenant keys needed | Medium to hard |
| Islands (Astro) | Very good | Server islands need a server | Medium | New framework |
| Headless commerce | Good with caching | A full commerce backend | Strong | Hard |

Ethiopia: median real-world download about 4.5 Mbps in H1 2026 (speedof.me), and mobile data got 20–82% dearer in December 2025 (shega.co). Every request and kilobyte still costs visitors.

## How small shops in Ethiopia and nearby markets sell

- Telegram channels and DMs plus Telebirr are the main channel. Fake-shop and fake-receipt scams are rising, so trust matters (thereporterethiopia.com/26781).
- Bumpa (Nigeria): Online, Manual and POS payments; the seller records manual payments on the order; slow bank confirmations show as "Attention".
- Selar: a virtual account per checkout matches transfers to orders automatically (needs a bank partner; not available to us yet).
- Paystack Storefront: stock per variant, low-stock alerts, statuses pending/delivered/cancelled/refunded.
- Jumia: sellers update stock daily and confirm or cancel within 24–48 h.

Common shape: an order record with a number and a status; the seller confirms a transfer from their phone using the transaction reference; stock is coarse (in stock / low / sold out); customers follow an order link, not an account.

Features by value for our owners: (1) orders with status and payment confirmation, (2) availability ("sold out", "today's menu"), (3) bookings with real open times, (4) order tracking link, (5) reviews with moderation, (6) customer login last, possibly never.

## The strategy: Bake, Overlay, Act

**Bake (static, in the HTML at publish).** Layout, words, photos, posts, SEO, and the catalog itself: item names, prices (minor units + currency), photos. The site is fast, findable, and works even when our API is down.

**Overlay (live, without a rebuild).** Things the owner switches during the day: sold out, back in stock, closed today, the banner. They live in our database and reach the site through the runtime info the site already reads, as a small addition to `/info` (item availability by key). The page shows baked values first and patches them in place without moving anything. Later, when traffic needs it, the same data is written as a per-site `live.json` file served from the edge with `stale-while-revalidate`, so page views never touch the database; the template code doesn't change.

**Act (dynamic, through the Data API, Postgres as the source of truth).**

- Orders: the basket posts the order; the server recomputes the total from the published catalog (never trusts the browser), refuses sold-out items, stores an order with a number and an unguessable token, and alerts the owner. Statuses: `placed → payment_claimed` (customer adds the Telebirr/CBE transaction ID) `→ confirmed` (owner checks their own statement and taps Confirm) `→ ready → delivered`, or `cancelled`. Never mark an order paid from a customer's claim alone. A future Chapa webhook sets `paid` through the same flow.
- Order tracking: a page on the site reads the order's status with its token.
- Bookings: the server computes open times from weekly hours, slot length, capacity and existing bookings; the widget fetches them only when opened; the owner confirms.
- Reviews: submitted, approved by the owner, baked in on the next publish.

**Not now:** server rendering or ISR for customer sites, per-site edge functions, a database per site, customer accounts, moving the template to Astro.

**How the AI builds it.** The agent never writes fetch, state or API code. Dynamic features are typed sections and switches in the locked template (`ordering`, `availability` on items, later `booking`); their runtime lives in the template and every value is checked by the schema. The agent writes content and turns features on.

**How edits reach live sites.** Operational switches: overlay, visible within about a minute, no rebuild. Content edits: rebuild and switch over atomically (today). A faster content-only rebuild that skips the AI and caches the template's dependencies is a later step.

## Build order

1. Availability: owner marks items sold out (dashboard and Telegram); the site shows it live and the basket refuses those items.
2. Orders v2: orders table, server-side total, order number and token, statuses, owner Confirm / Ready / Delivered in the dashboard and Telegram, transaction ID from the customer.
3. Order tracking page on the site.
4. Live file at the edge (when traffic needs it) and a faster content-only republish.
5. Bookings with open times.
6. Reviews with moderation.
7. Chapa through the same order flow, when the founder unblocks it. Customer accounts only if owners ask.

## Risks

- Fake payment proofs: the owner confirms against their own statement; nothing is marked paid automatically.
- Overselling with stale stock: coarse availability, checked again on the server at order time.
- API down: baked pages still work; ordering shows a clear message and the owner's phone and Telegram.
- Spam orders: per-site and per-IP limits like forms, honeypot and timing checks, abuse checks.
- Customer phone numbers and addresses: scoped to the owner, deleted after a retention period. Ethiopia's data-protection law needs the founder's legal check.
