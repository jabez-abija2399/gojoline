# Home pages of AI website builders (design patterns, as of Dec 2026)

Method: the live home pages were fetched directly on 2026-12-09 (Durable, Hostinger AI builder, 10Web, Wix AI builder, Framer, Squarespace, Shopify, Bolt, Take App), plus searches for African builders and 2026 landing-page trend write-ups. Fetches return text only, not rendered pixels, so the colour, motion and type notes are thin. Lovable returned 403, Wix.com root came back truncated, and v0.app served a docs page, so those three are only partly covered.

## Hero sections: headline, prompt box, previews, social proof

### Takeaway
2026 builder heroes fall into two camps. AI-app builders (Bolt, 10Web, Framer) put a working prompt box first. Small-business builders (Durable, Squarespace, Wix, Hostinger) use one button ("Start for free" / "Create with AI") plus a rotating preview of example sites by industry. Almost all of them put a trust line (rating, user count) right under the hero CTA.

### Cited Findings
- **Durable:** H1 "The complete AI business builder". Subhead "Launch a website, get customers, and grow your business faster with AI", then "Get online in 30 seconds." No prompt box, one "Start for free" button, and a trust line directly beneath: "4.8 Stars on Trustpilot", "Trusted by 3 million businesses." Next is a 7-slide industry slideshow ("Build your [industry] business, fast": coaching, handyman, cleaning, car detailing, landscaping, photography), each pairing a service photo with a template preview. — [Durable](https://durable.com/)
- **Durable** follows the slideshow with six industry category cards (Home Services, Health & Wellness, Food & Events, etc.), so visitors self-select their trade. — [Durable](https://durable.com/)
- **10Web:** H1 "Start from whatever you have." Subhead "Websites, stores and apps on a real backend. Free to build." The prompt box placeholder reads "Add what you already have and describe what you want…", with "Add files" (drag and drop), "Figma link" and a voice chat control. CTA "Build for free". Trust line: Trustpilot "Excellent 4.3/5", "Loved by millions", stats "Projects built: 2M+" and "From prompt to live: Minutes." — [10Web](https://10web.io/)
- **Bolt:** H1 "What will you build today?" Subhead "Create stunning apps & websites by chatting with AI." Prompt placeholder "Let's build a prototype...", with type tabs (Website, App, Prototype, Slides), import options (Figma, GitHub, template), two buttons ("Plan", "Build now"), and a "Trusted by" row of about 20 big-company names. — [Bolt](https://bolt.new/)
- **Framer:** H1 "Framer is the pro website builder with a world-class design agent". The hero shows a sample agent prompt in a chat-style box. The closing section repeats the prompt idea as quick-start chips ("Create personal portfolio", "Build startup site", "Launch landing page", "Start company blog") plus a "Start without AI" escape link. — [Framer](https://www.framer.com/)
- **Wix AI builder page:** Headline "Go from a prompt to a business-ready website". It shows one example prompt as text ("Create a cool online sunglasses store with a large image at the top…") rather than a live input, then a carousel of AI-generated sample sites (sports club, eyewear store, beauty clinic, podcast) with a visible "stop animation" control (accessibility). Every section ends with the same single CTA, "Create with AI". — [Wix AI website builder](https://www.wix.com/ai-website-builder)
- **Squarespace:** a short emotional H1, "A website makes it real.", one "Get Started" CTA with "Start for free. No credit card required.", and a rotating carousel of five lifestyle photos of small-business owners (tutor, creative, plants, barber, wellness). A stats band follows: 14M+ entrepreneurs, $36B+ earned, 200+ countries. — [Squarespace](https://www.squarespace.com/)
- **Shopify:** "Be the next ___" with a rotating word ("solo-preneur", "household name", "store they line up for"…) on a single static 1920×1080 hero image, not a video. One CTA, "Start for free". It also has a "Copy prompt" block ("I want to start a Shopify store…") aimed at people who use their own AI agent. — [Shopify](https://www.shopify.com/)
- **Hostinger AI builder:** the meta description is the promise: "Describe your idea and Hostinger's AI website builder creates your site in minutes." First CTA "Try for free" + "No credit card required." A promo banner sits above the hero ("Cyber Week Up to 85%"). — [Hostinger](https://www.hostinger.com/ai-website-builder)
- A 2026 trend write-up says the typical hero is "a short headline, one supporting sentence, one or two buttons and a picture of the product", recommends putting social proof in the hero, and says single-product tools should lead with a traditional hero rather than a bento grid. — [SaaS Hero via search summary](https://www.saashero.net/design/top-landing-page-design-trends/); [Pravin Kumar](https://www.pravinkumar.co/blog/bento-grids-b2b-saas-homepage-design-trend-2026)
- SaaSFrame's 2026 trend list names "story-driven hero sections" that show product value before the scroll (Notion, Linear, Framer) and "immersive product previews" (Amplitude's embedded interactive demo). — [SaaSFrame](https://www.saasframe.io/blog/10-saas-landing-page-trends-for-2026-with-real-examples)

### Inferences
- For Gojoline the best fit is a hybrid: a short promise headline (Durable/Squarespace style) plus a real "describe your business" box (10Web/Bolt style) with tappable example chips by Ethiopian trade (café, hotel, clinic, shop). A box beats a bare button because the product *is* chat. Chips help non-technical users who freeze at an empty field, the same reason Framer uses quick-start chips.
- Trust line directly under the CTA (rating / count) is near-universal. Gojoline has no big numbers yet, so it needs honest substitutes: "Pay in Birr", "Amharic and English", "First draft free", "No card needed".
- Rotating example sites by industry (Durable, Wix) show "what you'll get" faster than product UI screenshots. On a phone, one static, pre-rendered generated-site mockup per trade (lazy chips switch it) is lighter than an auto-playing carousel. If anything does auto-rotate, give it a pause control like Wix's.
- Voice input (10Web) could matter for Amharic users who type slowly on phones. Not verified as a need; flag for user research.

### Gaps
- Lovable (403) and v0 (docs page served) hero details were not retrieved. Webflow, Carrd (redirect not followed in time) and Gamma were not fetched.
- Text fetches do not show visual hierarchy, colours or whether heroes animate on mobile.

## Showing "fast and easy"

### Takeaway
Builders state a time claim in the hero ("30 seconds", "minutes"), then back it with a 3–4 step section and, increasingly, a "money/time saved" comparison against hiring a developer or buying many tools.

### Cited Findings
- Durable's time claims are inconsistent across the page: "Get online in 30 seconds" (hero), "in seconds" (FAQ), "in minutes" (closing). It has no step-by-step section. — [Durable](https://durable.com/)
- Hostinger: "No experience? No problem." with 3 steps (Describe your idea → Make it yours → Take it online), the closing line "Your idea. Live. Today.", and savings stats "8+ weeks saved", "12+ hours saved", "$5,000+ saved". — [Hostinger](https://www.hostinger.com/ai-website-builder)
- Wix: 4 steps, "Describe your vision → Watch AI build your website → Make it yours → Publish and grow", and an FAQ entry "How long does it take?". — [Wix AI website builder](https://www.wix.com/ai-website-builder)
- Squarespace: a 6-step "How to build a website" list; Shopify: 3 steps ("Add your first product", "Customize your store", "Set up payments") with the CTA "Take your shot". — [Squarespace](https://www.squarespace.com/); [Shopify](https://www.shopify.com/)
- Durable's pricing teaser frames value as replacement: "$396/m" for seven typical tools vs "$25/mo". 10Web says "What you would hire a developer for". — [Durable](https://durable.com/); [10Web](https://10web.io/)
- Durable shows a sample chat with its "always-on AI business partner" as a static mock conversation, not a video. — [Durable](https://durable.com/)
- South African Lekker.build compares its R69/month to the R3,000–4,000/month some web designers charge. — [TechCentral, 18 Mar 2026](https://techcentral.co.za/sa-start-up-uses-ai-to-build-websites-for-r69-month/279134/)

### Inferences
- Pick one time claim and keep it consistent (Durable's mixed claims weaken trust). It must be honest for Gojoline's real generation time on a slow link.
- A 3-step strip (Tell us about your business → See your site → Go live, pay in Birr) fits 360 px as a vertical list with numbers. Hostinger's 3 is the right count.
- A scripted, static mock chat (Amharic message in, site card out) shows the product in a few KB of HTML. That beats a video on slow 3G.
- A local "vs hiring a web designer in Birr" comparison is the most persuasive cost frame (Lekker.build, Durable). The real local designer prices need sourcing before any figure is published.

### Gaps
- No source measured which "fast" framing converts best. No hero-video vs static comparison data was found.

## Showcase of customer sites, testimonials, logos

### Takeaway
Mature builders show real customer sites (Squarespace's list of ~40 live sites, Shopify's brand cards). AI-first builders mostly show generated or template examples plus aggregate ratings, because they have fewer recognisable customers.

### Cited Findings
- Squarespace: "Trusted by 14 million entrepreneurs worldwide" with a row of customer headshots, a grid linking to /showcase, and "Websites made with Squarespace" listing about 40 real customer domains. No written testimonials. — [Squarespace](https://www.squarespace.com/)
- Shopify: logo-free image cards linking to live merchant sites (Glossier, East Fork, Kotn…), plus three case-study cards with outcomes ("launched from a home, now a $4M+ business") and one named CEO testimonial. — [Shopify](https://www.shopify.com/)
- Durable: three short quote testimonials, e.g. "everything felt really obvious", and one about a user with no computer skills building a site. A stats band shows a "0+" businesses figure that looks like a counter-animation rendering bug, and its "10M+ sites" badge conflicts with an "11M+" stat. — [Durable](https://durable.com/)
- Hostinger: six testimonials with name and role (Business owner, Founder, Artist…) and an unnamed "Made with Hostinger" image strip. — [Hostinger](https://www.hostinger.com/ai-website-builder)
- Take App: merchant demos built as realistic mini-stores (an Italian restaurant with menu and prices, a pizza order with pickup times and payment-proof upload), plus testimonials filtered by country. — [Take App](https://www.take.app/)
- Framer links to a separate showcase ("See Framer sites") and shows customer-story names (Miro, Perplexity, Zapier) rather than putting sites on the home page. — [Framer](https://www.framer.com/)
- The 2026 trend write-ups favour real UI and real customer contexts over abstract illustration (Linear's bento uses only real screenshots; Coherence shows its real interface). — [SaaSFrame](https://www.saasframe.io/blog/10-saas-landing-page-trends-for-2026-with-real-examples); [search summary of trend sources](https://www.pravinkumar.co/blog/bento-grids-b2b-saas-homepage-design-trend-2026)

### Inferences
- Gojoline should show example sites for recognisable Ethiopian trades (a café menu in Birr, a hotel with rooms, a clinic with opening hours, a shop) as phone-shaped screenshots: Take App-style "realistic mini-sites". Until real customers exist, label them clearly as examples, not customers (QUALITY/"never fake results").
- Testimonials with face, name, business and city ("Hana, café owner, Bahir Dar") will carry more weight locally than big global logos. Add them only when real.
- Animated stat counters can break (Durable's "0+"), so render final numbers in HTML.

### Gaps
- No data on whether showcase galleries lift conversion for small-business audiences.

## Visual style trends and what survives 360 px / slow 3G

### Takeaway
2026 trends are bento grids for feature sections, product-led heroes, purposeful micro-animation, and either restrained light layouts or dark glow styles (dev-tool builders). Big brands still use single static hero images, not video.

### Cited Findings
- Two sources claim "67% of the top 100 SaaS products on ProductHunt use bento grid layouts in 2026". The underlying report could not be found, so treat it as unverified. — [search summary of Pravin Kumar / SaaS Hero](https://www.pravinkumar.co/blog/bento-grids-b2b-saas-homepage-design-trend-2026)
- Trend sources list "micro animations with purpose" (a hover that demonstrates the feature), split-screen layouts, modular layouts, and "playful typography and color". — [SaaSFrame](https://www.saasframe.io/blog/10-saas-landing-page-trends-for-2026-with-real-examples)
- One source calls dark mode with glassmorphism a standard; others stress restraint. The sources disagree. — [search summary](https://www.saashero.net/design/top-landing-page-design-trends/)
- Bolt's hero uses a decorative "glow.svg" (dev-tool glow style). — [Bolt](https://bolt.new/)
- Framer's platform section is a feature grid of mini UI panels: Core Web Vitals (LCP 1.1 s), CMS table, SEO panel, locale completion %. — [Framer](https://www.framer.com/)
- Shopify's hero is a static image with a rotating word, not a video. — [Shopify](https://www.shopify.com/)
- Wix offers a "stop animation" control on its auto-playing carousel. — [Wix AI website builder](https://www.wix.com/ai-website-builder)

### Inferences
- **Holds up at 360 px / slow 3G:** large, bold system- or subset-font headlines; a single-column stack; bento grids that collapse to one column (each tile = one benefit); CSS-only micro-motion behind `prefers-reduced-motion`; the rotating-word headline (text only, cheap); small WebP/AVIF phone mockups that are lazy-loaded below the fold.
- **Does not hold up:** auto-playing hero video, WebGL or 3D, heavy scroll-jacking, glassmorphism blur stacks (slow on low-end Android), multiple web fonts (Ethiopic font files are large, so subset them or use one family), and big logo walls.
- Dark "glow" styling reads as a developer tool (Bolt). The warmer, photo-led style of Squarespace and Durable suits café and clinic owners better.

### Gaps
- No measured page weights or slow-3G load times for these home pages were collected. No Amharic or Ethiopic typography guidance was found in this pass.

## Calls to action: wording, number, placement

### Takeaway
One verb-led CTA phrase repeated in the header, hero, after key sections and at the close is the dominant pattern. It is paired with a risk-reducer micro-line ("No credit card required").

### Cited Findings
- Durable uses "Start for free" three times (header, hero, closing). — [Durable](https://durable.com/)
- Wix repeats "Create with AI" after nearly every section, including steps, Aria and the closing. — [Wix AI website builder](https://www.wix.com/ai-website-builder)
- Squarespace: "Get Started" + "Start for free. No credit card required.", closing with "No credit card required. Cancel anytime." — [Squarespace](https://www.squarespace.com/)
- Take App repeats "Start free" in the header, hero and closing. — [Take App](https://www.take.app/)
- Bolt uses two buttons ("Plan", "Build now"). Framer pairs its main CTA with a "Start without AI" escape. 10Web: "Build for free". Shopify closes with "Take your shot". — [Bolt](https://bolt.new/); [Framer](https://www.framer.com/); [10Web](https://10web.io/); [Shopify](https://www.shopify.com/)

### Inferences
- Gojoline: a single CTA phrase in both languages (e.g. "Build my site free" / an Amharic equivalent), repeated. On mobile, a sticky bottom CTA bar that appears after the hero scrolls away fits thumb reach. None of the fetched pages could confirm sticky mobile CTAs (text-only fetch), so this is a recommendation, not an observed pattern.
- Where the hero has a prompt box, submitting the box *is* the CTA, so avoid a competing second button.

### Gaps
- Sticky mobile CTA usage on these sites was not observable via text fetch.

## Trust for first-time, non-technical owners

### Takeaway
Trust is built with free-start/no-card lines, money-back guarantees, FAQs of 6–15 plain questions, security/uptime claims, and (for Take App) local payment methods shown by name.

### Cited Findings
- Hostinger: "30-day money-back guarantee", "Cancel anytime", "24/7 support"; 15-question FAQ incl. "suitability for beginners". It also shows renewal prices next to promo prices. — [Hostinger](https://www.hostinger.com/ai-website-builder)
- 10Web: SSL, daily backups, and a "security check before publishing" on every build; 30-day money-back on paid plans (stated in the FAQ). — [10Web](https://10web.io/)
- Squarespace: ICANN accredited registrar, SSL, WAF, DDoS protection, 24/7 support and a status page; 11-question FAQ with prices ($19/mo after 14-day trial). — [Squarespace](https://www.squarespace.com/)
- Wix: FAQ "Can I use it for free?" answered plainly (building free; domain/payments need Premium) plus "Is it mobile-friendly?"; infrastructure cards (99.99% uptime, accessibility built in). — [Wix AI website builder](https://www.wix.com/ai-website-builder)
- Durable: 6-question FAQ; no guarantee stated. — [Durable](https://durable.com/)
- Take App: "Pay 0% sales commission", with an FAQ caveat that payment providers charge their own fees; "Supporting small businesses since 2020". — [Take App](https://www.take.app/)

### Inferences
- Gojoline trust stack (mobile, short): "Free to try · Pay in Birr · Amharic & English · Real people help on Telegram", a 5–7 question FAQ (cost in Birr, how to pay, who owns the site, can I change it, what if I don't like it, is my business info safe), and a visible report-abuse/terms link (Phase 1 requirement).
- Show prices in Birr with no hidden renewal surprises. Hostinger's discount-plus-renewal pattern is honest but complex, so keep one simple price.
- Any guarantee is a legal/payment decision for the founder; do not invent one.

### Gaps
- No evidence was found on which trust elements matter most to Ethiopian SMB owners specifically.

## Africa / emerging-market builders and localisation

### Takeaway
Localisation in African-market tools is mostly about money and channels (local currency, mobile money by brand name, WhatsApp), and much less about home-page language. Even local builders often keep English pages. That leaves an opening for a genuinely Amharic-first page.

### Cited Findings
- Take App (WhatsApp ordering): hero shows a WhatsApp chat in which a customer gets a store link. WhatsApp "Official Partner" badge, "email isn't needed", payment logos grouped by region, "100+ payment methods", and an **Ethiopia example priced ETB 3,000** with testimonials filterable by country (Ethiopia linked). Pricing is still USD. — [Take App](https://www.take.app/)
- WebYetu (Tanzania) argues global builders fail African SMBs because they bill in USD (exchange-rate risk) and rely on PayPal/Stripe. It bills in flat TZS and integrates M-Pesa, Tigo Pesa, Airtel Money, Halopesa. Its blog is in English with only the closing CTA in Swahili. — [WebYetu blog](https://webyetu.online/blog/62/why-global-web-builders-fail-african-small-businesses-webyetu-solution)
- Lekker.build (South Africa, Mar 2026): AI one-page sites for plumbers, hairdressers, etc. at R69/month including a domain. WhatsApp prompting is planned because WhatsApp is "the major platform they use to run their businesses". — [TechCentral](https://techcentral.co.za/sa-start-up-uses-ai-to-build-websites-for-r69-month/279134/)
- Hostinger launched in Nigeria (Dec 2025) with naira payment. No local-language interface was mentioned. — [AllAfrica](https://allafrica.com/stories/202512140027.html)
- Other African AI builders surfaced: Ojamaker, Tradift (Nigeria, "stores in seconds", pitched at inconsistent internet and mobile-first use), eaziebuy, and Jiinubi. These are vendor or press claims and were not verified. — [search results incl. TechCabal, AllAfrica](https://allafrica.com/stories/202506050525.html)
- Framer's home page shows a "Localization" panel with locale completion stats, a sign that the global builders sell localisation as a feature, not that their own pages are localised. — [Framer](https://www.framer.com/)

### Inferences
- Gojoline's localisation should be visible in the hero itself: an Amharic headline by default (language toggle in the header), prices in Birr, payment names local users recognise, and Telegram as the support/notify channel (Telegram is to Ethiopia roughly what WhatsApp is elsewhere; this is general knowledge, not sourced here).
- Take App's Ethiopia example pairs ETB with "MTN Momo", but MTN does not run mobile money in Ethiopia (telebirr and M-Pesa Ethiopia are the local wallets; general knowledge, unverified here). Shallow localisation like this is easy for locals to spot, and getting such details right is a credibility edge for Gojoline.
- Chapa is postponed per project rules, so the home page should only claim payment methods that actually work (the manual provider). Avoid showing wallet logos that aren't supported.

### Gaps
- No Ethiopian site builder's home page was found or reviewed. No Amharic-language builder home page was found.
- Hostinger/Wix localised African pages (pricing in local currency on-page) were not fetched.
