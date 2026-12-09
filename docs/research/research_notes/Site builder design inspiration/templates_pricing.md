# Templates gallery and pricing page design patterns (website builders, 2025–2026)

Research date: 2026-12-09. Pages were fetched as text, so visual details such as hover states, colours and exact mobile rendering often could not be confirmed; the notes say so where that applies. Several sources blocked automated fetches (Webflow templates: header error; TechCabal: 403; Squarespace /templates showed only navigation).

## Templates gallery: filtering, previews, "use this template" flows, card design, quantity

### Takeaway
The big galleries (Wix, Framer, Shopify) are large catalogues: a filter bar by type and industry, image-first cards with a name and one short qualifier, and two actions (preview or view, and edit or use). For a small, chat-first builder, Wix's card copy ("Good for: Hair Salons, Beauty Spas, Barber Shops") and Shopify's removable filter chips carry over best. The 2,000+ template catalogue and 250-page pagination do not fit a 360 px phone on a slow connection.

### Cited Findings
- **Wix**: headline "Pick the Website Template You Love". Above the grid: All Templates, Blank Templates, and Collections ("New Templates", "Most Popular"). Filters: **Type** (One Page, eCommerce, Portfolio & CV, Blog) and **Industry** (15 options, e.g. Restaurants & Food, Travel & Tourism). Each card has a thumbnail, a name in the form "Descriptor (Style)" (e.g. "Hair Salon (Simple)", "Plumber (Traditional)"), a "Good For:" line, a short description naming the bundled apps (Bookings, Events), and two links, **Edit** and **View**. The catalogue is "2,000+" templates over numbered pages 1–250. The AI builder is a separate entry point, not part of the gallery. — [Wix templates](https://www.wix.com/website/templates)
- **Framer**: sort tabs Trending (default), Best and Recent, each its own URL. Filter row: All, Price, Style. Cards show the template name, the creator, sometimes an "Agent" badge, and a price ("Free" or $19–$149). On free cards the price label itself is the action and links straight to duplicating the template. Paid templates go to external checkout (Polar, Gumroad and others). About 60 cards per page with "Next page". There is a new "Agent Templates" banner for templates that AI agents can edit. — [Framer templates](https://www.framer.com/marketplace/templates/)
- **Shopify Theme Store**: active filters show as removable chips with "Clear" (e.g. Free price, Food and drink industry, catalog size "Some (11-100+)"). Shortcuts: All themes, Large catalogs, Small catalogs, Free themes, Trending this week, New themes. Cards have a thumbnail, name, price and a "New" tag, and link to "View theme" (preset pages). Testimonial images are labelled "Mobile preview for [theme]". Positioning line: "Hundreds of themes, millions of merchants". — [Shopify themes](https://themes.shopify.com/)
- **Squarespace**: the marketing navigation links to a "Build with AI" card ("Create a personalized website with ease") next to templates, and to "Made with Squarespace", described as "A collection of inspirational websites by real Squarespace users" (/showcase). The industry navigation has 10 categories with 6 sub-industries each. — [Squarespace templates page (navigation only)](https://www.squarespace.com/templates)
- A Packt book on Squarespace shows its template picker filtering by TYPE (features) or TOPIC (project type). — [Packt, Squarespace from signup to launch](https://packtpub.com/en-th/product/squarespace-from-signup-to-launch-9781801813082/chapter/chapter-3-setting-up-your-squarespace-site-6/section/choosing-a-template-ch06lvl1sec35)
- Squarespace's editor has a device preview icon for switching to mobile view, and tutorials warn that it may not match real devices exactly. — [Squarespace support](https://support.squarespace.com/hc/en-us/articles/205815398-How-will-my-site-appear-on-mobile-devices)
- Hick's-law-style guidance (NN/g): static comparison sets work best with fewer than 5 items. This is about comparison tables, but it supports showing a small curated set. — [NN/g comparison tables](https://nngroup.com/articles/comparison-tables/)

### Inferences
- **Card pattern to copy (Wix):** name the template by business plus style ("Café (Warm)", "Clinic (Clean)"), add a one-line "Good for: cafés, juice bars, bakeries", and offer two clear actions, **View** and **Use this**. The "Good for" line suits non-technical owners, who think in businesses, not styles. In Amharic the line should be short; translated industry names (e.g. ካፌ, ሆቴል, ክሊኒክ) are often longer, so the cards need flexible height, not fixed two-line clamps.
- **Filter pattern (Shopify chips):** use one horizontally scrollable row of business-type chips (All · Café · Hotel · Clinic · Shop · Salon · School · Church/Mosque · NGO). A selected chip stays visible and is removed with one tap. At 360 px a chip row with horizontal scroll beats a dropdown or sidebar. Ethiopic labels need ≥44 px tap height and enough line-height (Ethiopic glyphs are taller and denser).
- **Quantity:** for Gojoline (one fixed site template, AI-generated variations), show about 8–12 curated "examples", 1–2 per business type, not a catalogue. Lazy-load thumbnails (WebP/AVIF, ~20–40 KB each, with a fixed aspect ratio to avoid layout shift). Framer's 60-per-page and Wix's 2,000+ are wrong for slow 3G.
- **Preview:** a phone-first preview, with Shopify labelling mobile previews explicitly, is the right default for Ethiopian visitors, who mostly browse on phones. Offer a phone/desktop toggle only inside the full preview, not on cards. Hover video previews (seen in some galleries) need hover and bandwidth, so they don't work on 360 px touch screens or slow connections. Avoid them.
- **"Use this" for a chat builder:** because Gojoline builds from chat, "Use this" should open the chat with a pre-filled prompt (e.g. "Make a site like this for my café called …"). Squarespace's "Build with AI" card next to templates and Framer's one-tap duplicate (price label = action) both point to one-step flows. Always include a "Start from my own description" card first or last, the way Wix includes "Blank Templates".

### Gaps
- Could not verify hover behaviour (Wix "Edit/View" on hover vs. always visible), Webflow's gallery (fetch failed), Canva Websites, Carrd's template picker, Durable's examples or Notion/Super template galleries.
- No primary research found on the optimal number of templates for small-business users.

## Real customer sites vs. demo templates; making templates feel local and personal

### Takeaway
Leading builders keep real customer showcases separate from demo templates (Squarespace "Made with Squarespace" at /showcase; Shopify merchant testimonials with mobile previews). They make templates feel personal by naming them after the business they suit, not by abstract style names.

### Cited Findings
- Squarespace keeps a separate "Made with Squarespace" showcase described as "inspirational websites by real Squarespace users", linked from the Resources menu as "Customer Examples". — [Squarespace](https://www.squarespace.com/templates)
- Shopify's theme store pairs themes with merchant testimonials and labelled mobile previews ("Mobile preview for [theme]"), in a carousel ("1 / 6"). — [Shopify themes](https://themes.shopify.com/)
- Wix's template names and "Good For" lines use the owner's own business vocabulary ("Hair Salons, Beauty Spas, Barber Shops"). — [Wix templates](https://www.wix.com/website/templates)
- Durable shows trust as "3,000,000+ businesses" and a 4.8-star Trustpilot rating on its pricing page, not as individual customer sites. — [Durable pricing](https://durable.com/pricing)

### Inferences
- For Gojoline: label anything that is a demo as a demo ("Example site", ምሳሌ). Once real sites exist, add a separate "Made with Gojoline" strip with owner permission, business name, city (Addis Ababa, Bahir Dar, Hawassa) and a phone screenshot. Mixing the two misleads, and the honesty rules below apply.
- Local feel comes from content, not layout: Amharic-first demo copy, Birr prices on demo menus, Telebirr/phone-call buttons, Ethiopian photography (buna ceremony, injera, local storefronts), Ethiopian holidays (Meskel, Timket, Eid) in event examples, and bilingual toggles shown in the preview.
- Showing each example in Amharic and English (a small "አማርኛ / EN" switch on the preview) proves the core promise better than any copy.

### Gaps
- No verified data on whether real-customer showcases convert better than demo templates.
- Did not find an African or Ethiopian site builder with a localized template gallery to cite.

## Pricing pages: mobile plan cards, monthly/yearly toggle, recommended plan, mobile comparison tables, credits, FAQ, guarantees, free plan

### Takeaway
2025–2026 builder pricing pages use the same skeleton: billing toggle with a savings label, 3 cards with one "Most Popular" highlight, a credits number on each card, a check/dash comparison table, and an FAQ. On phones the evidence favours stacked cards with accordions over wide horizontal tables, and credits explained with concrete "what one credit buys" examples (Lovable).

### Cited Findings
- **Durable**: billing toggle Monthly/Yearly labelled "Save 15%". A banner above the cards lists what every plan includes (SEO, hosting, unlimited traffic, CRM). Three cards: Free ($0, "preview site", 300 AI credits), **Launch** ($25/m, "Most Popular" badge, 1,000 AI credits/mo) and Grow ($49/m, 4,000 AI credits/mo). Then a comparison table with checks and dashes grouped by section, a 7-question FAQ (domains, ownership, keeping the domain after cancelling), a Trustpilot rating and the "3,000,000+ businesses" claim. No money-back guarantee. The comparison table showed $22/$41 while the cards showed $25/$49, an unexplained mismatch (probably yearly vs. monthly) that a text extraction flagged as confusing. — [Durable pricing](https://durable.com/pricing)
- **Lovable** (AI builder credits): opens with "Start for free. Upgrade to get the capacity that exactly matches your team's needs." The free plan gets daily build credits. Paid plans get monthly credits plus daily grants. Daily credits expire each day. Monthly credits expire two months after issue. Top-up credits last 12 months. A table gives cost per prompt (e.g. ~0.50 credits for a styling change, ~1.70 for a landing page with generated images). The FAQ covers what a credit is, expiry, what happens on cancel, and that credits are not refundable. — [Lovable pricing](https://lovable.dev/pricing)
- **Hostinger Website Builder**: three cards (Premium, Unlimited, Pro), each with a struck original price, a discounted monthly price, a % badge ("Special offer • 85% off"), "Today you pay $95.52 for 48 months", "Renews at $10.99/mo for 12 months", and a credits line ("Get 2x Hostinger credits, 500 instead of 250"). The section header shows "30-day money-back guarantee", "Cancel anytime", "24/7 support". No visible countdown clock, but a banner reads "Last chance! Cyber Week Up to 85%". — [Hostinger website builder](https://www.hostinger.com/website-builder)
- **Carrd**: yearly-only prices with the aside "(yup, per _year_)". Leads with the lowest "from" price. Tiers are named by capacity (number of sites). The compare section is checklists. Offers a 7-day Pro trial with "no payment or credit card required". — [Carrd Pro](https://carrd.com/pro)
- NN/g: comparison tables suit "pricing packages" and "membership levels". Static tables are best for fewer than 5 items. Locking headers and letting users choose a subset make large tables usable on mobile. — [NN/g comparison tables](https://nngroup.com/articles/comparison-tables/)
- Smart Interface Design Patterns (Vitaly Friedman): on mobile, lead with who each plan is for. Show key differences and price first and hide the rest behind show/hide or accordions (Gusto). Avoid horizontal comparison tables, because users "tend to get lost in a large table". If comparison is needed, let users compare 2 plans at a time (Dropbox). Consider a "find your plan" question (business type, team size), as Jira, Monday and Intercom do. No original study is cited. — [Smart Interface Design Patterns](https://smart-interface-design-patterns.com/articles/pricing-plans/)
- CXL's study of SaaS pricing pages found 11% of sites removed the pricing table on mobile, and recommends repackaging it as cards. — [CXL via search summary](https://cxl.com/blog/mobile-saas-pricing-pages?ref=refind) (seen through a search summary only, not fetched)
- Contentsquare advises keeping product titles, prices and CTAs fixed at the top of a comparison matrix. — [Contentsquare](https://contentsquare.com/blog/comparing-products-design-practices-to-help-your-users-avoid-fragmented-comparison-7) (search summary only)

### Inferences
- **Layout for Gojoline at 360 px:** use a segmented toggle "Monthly | Yearly – 2 months free" at the top. The phrase "2 months free" is clearer to non-technical owners than "Save 17%" and is honest (10 × monthly). Below it, stack three cards vertically with **Starter** first or visually highlighted ("Most popular" / "ብዙዎች የሚመርጡት"), or reorder so the recommended plan appears first on mobile. Each card shows: a one-line "for whom" (e.g. "For a café or shop that wants to be found"), a big price ("499 ብር / በወር"), a yearly equivalent line, the number of AI changes per month as a plain number, 4–5 key features, and one full-width button.
- **Comparison:** replace the wide table with a per-feature accordion ("See all features") or a 2-plan compare (Dropbox pattern). If a table is kept, use a sticky header row with plan names and prices, 3 columns maximum, and short Ethiopic labels. Amharic labels wrap more, so allow two-line rows instead of truncating.
- **Credits ("changes") explained simply:** follow Lovable's examples table but in owner language: "1 change = one request like 'add our new menu' or 'change the colour to green'. Starter includes N changes a month." Show what happens when changes run out ("Your site stays live; buy a top-up of X changes for Y Birr"). Say whether unused changes roll over and how long top-ups last (Lovable: 12 months). Put a top-up row under the cards, not as a fourth plan.
- **Free plan positioning:** Durable frames Free as "test your idea / preview site", Carrd uses a no-card trial, and Lovable uses daily free credits. For Gojoline: "Free: build and preview your site, publish on a gojoline subdomain with a small badge". Clear limits matter more than generosity.
- **Trust strip** (Hostinger pattern) under the toggle: "Cancel anytime · Pay with Telebirr or CBE · Help in Amharic on Telegram". Add a guarantee only if the operation can honour it with manual refunds.
- **FAQ** (Durable and Lovable topics adapted): How do I pay? How long until my plan is active? What is a "change"? What happens if I stop paying (site goes back to free, data kept, as at Bumpa)? Can I use my own domain? Do I own my site?
- **Performance:** keep the pricing page static (no client-side pricing calculators that need large JS), with prices rendered server-side from integer minor units in one config.

### Gaps
- No Baymard or NN/g primary study specifically on mobile pricing pages was fetched. Mobile table guidance comes from secondary practitioner sources.
- Could not confirm how Durable, Hostinger or Wix visually render their cards at 360 px (stacked vs. carousel).

## Local-currency pricing and payment in emerging markets (mobile money, bank transfer, manual confirmation)

### Takeaway
Global builders localize currency for display (Hostinger ₦, Canva ₹ with lower regional prices), but true local payment rails are mostly offered by local players: Bumpa (Nigeria) with bank transfer, USSD and QR, and Truehost (Kenya) with KSh and M-Pesa. Manual transfer flows across SaaS products follow one pattern: show account details, upload proof, admin verifies, then activate. No source publicly commits to a specific activation time.

### Cited Findings
- **Hostinger Nigeria**: prices use ₦ before the amount with comma separators ("₦990/mo (83% off)"). The real charge is shown as "Today you pay ₦47,520 for 48 months", with "Renews at ₦4,190/mo for 12 months. Cancel anytime." and the note "The monthly rate reflects the total plan price divided by the number of months in your plan." — [Hostinger NG pricing](https://www.hostinger.com/ng/pricing)
- Hostinger entered Nigeria in December 2025 with AI tools and naira payments. — [TechAfrica News](https://techafricanews.com/2025/12/09/hostinger-launches-in-nigeria-offering-ai-powered-tools-for-entrepreneurs); [allAfrica](https://allafrica.com/stories/202512140027.html)
- **Bumpa (Nigeria)**: billing selector "quarterly / biannually / yearly" (no monthly). The comparison table labels yearly "Save 20%", and the page says "Save up to 20% on a yearly plan" with subtext "Pay less for more subscription coverage when you bulk purchase". The headline is the quarterly total with the monthly equivalent underneath: "N15,000 — Billed quarterly. (₦5,000 per month)". The FAQ lists card, **bank transfer, QR code and USSD**. Subscriptions are not auto-renewed except for card payments. A lapsed plan drops to free, keeps the data and loses premium features. Add-ons (messaging credits, custom domains) are bought separately. There is a "Find your plan" helper. — [Bumpa pricing](https://getbumpa.com/pricing). Note: Bumpa's own support articles give inconsistent naira figures for some plans. — [Bumpa support](https://support.getbumpa.com/support/solutions/articles/150000024383-bumpa-subscription-plans)
- **Selar (Nigeria)**: the Pro plan can be paid Monthly, Quarterly, Biannually or Yearly, saving 9% on quarterly or biannual payments. — [Selar blog](https://selar.com/blog/?p=3942)
- **Canva India**: Pro is about ₹4,000/year for one person (differential regional pricing; the US equivalent is much higher). Payment via **UPI**, with UPI Autopay for recurring Pro payments up to ₹15,000. — [Canva help: pay via UPI](https://www.canva.com/help/pay-via-upi/); [Canva help: UPI Autopay](https://www.canva.com/en_in/help/pay-upi-autopay/); [Business Today](https://www.businesstoday.in/technology/news/story/canva-review-the-design-platform-that-turned-visual-communication-into-a-utility-507634-2025-12-22)
- **Kenya**: a Kenyan comparison lists Truehost's builder in KSh (Hobby ~KSh 136/month or KSh 1,360/year; another page gives ~KSh 204/month, so the figures conflict) and stresses M-Pesa acceptance and renewal prices as the real differences. — [Business Radar KE](https://businessradar.co.ke/ai-website-builder-kenya/)
- **Manual payment pattern**: SaaS billing modules describe the customer uploading proof of payment, then an admin reviewing it and marking the payment complete to activate the subscription. — [SaaSykit offline payments docs](https://saasykit.com/docs/payment-providers/offline); [Stora manual payment subscriptions](https://intercom.help/stora/en/articles/6189277-how-manual-payment-subscriptions-work). Paystack Kenya offline top-ups ask users to upload proof of payment "so our team can apply the correct balance". — [Paystack support](https://support.paystack.com/en/articles/2532162). A WordPress plugin (AfriDirect) adds bank transfer, mobile money and proof-of-payment upload with admin approve or reject plus notes. — [AfriDirect Payment](https://ja.wordpress.org/plugins/afridirect-payment/)

### Inferences
- **Birr display:** write "499 ብር" / "ETB 499" with the currency next to the number, comma thousands ("1,299"), and no decimals. Show the yearly price as the total ("4,990 Birr / year") with "≈ 416 Birr a month · 2 months free" underneath (Bumpa and Hostinger pattern), so the amount the owner actually transfers is never hidden.
- **No auto-renew with manual payment** (Bumpa pattern) should be stated plainly: "We'll remind you on Telegram/SMS before your plan ends. Nothing is charged automatically."
- **Manual payment flow (a pattern assembled from the sources):** (1) Choose plan. (2) Payment screen with the Telebirr merchant/short code and the CBE account number in large type, a copy button for each, the exact amount, and a unique reference code to put in the transfer reason. (3) "I've paid" form that takes the transaction ID, an optional screenshot upload, and the phone number. (4) Status screen "Waiting for confirmation – usually within X hours (8:00–20:00)" with a Telegram help link. (5) Notification when activated. Only promise a confirmation window the operator can keep; no source sets a norm.
- Show Telebirr and CBE logos on the pricing page itself (trust strip), not only at checkout. Ethiopian owners should see "I can pay this way" before they choose a plan.
- Payment instructions must be fully translated into Amharic, with numbers kept in Western digits for copy-paste reliability.

### Gaps
- Found no Ethiopian SaaS or site builder pricing page to cite (Telebirr/CBE manual-confirmation UI examples).
- Hostinger NG's payment methods for buying plans were not listed on the fetched page. The TechCabal article (403) may have had details.
- No public benchmark for manual-payment activation times.

## Launch offers and discounts: strike-through prices, countdowns, badges, shown honestly

### Takeaway
Strike-through prices with % badges and multi-year "per month" rates (Hostinger) are the dominant builder pattern but sit close to the line: honesty depends on showing the amount charged today and the renewal price next to the deal. US regulators treat fake countdown timers and drip pricing as dark patterns.

### Cited Findings
- Hostinger shows "$12.99 → $1.99/mo", "85% off", then "Today you pay $95.52 for 48 months" and "Renews at $10.99/mo for 12 months". Urgency comes from a "Last chance! Cyber Week" banner and "Secure your deal before it's gone", without a visible clock. — [Hostinger website builder](https://www.hostinger.com/website-builder)
- The FTC staff report "Bringing Dark Patterns to Light" (2022) lists baseless countdown timers and drip pricing (adding mandatory charges late) as dark patterns. — [Davis+Gilbert summary](https://www.dglaw.com/ftc-staff-report-brings-dark-patterns-to-light/); [deceptive.design](https://www.deceptive.design/articles/the-ftc-zeroes-in-on-fake-countdown-clocks-and-pre-checked-boxes)
- The FTC published a fees rule addressing drip pricing (Federal Register, 10 January 2025). Its exact current scope was not verified. — [Federal Register](https://www.govinfo.gov/content/pkg/FR-2025-01-10/html/2024-30293.htm)
- Legal commentary: a countdown claim is false if the offer continues after the timer hits zero or the timer resets on reload. — [Revision Legal](https://revisionlegal.com/internet-law/ecommerce-false-advertising-fake-sales-timers-dark-patterns/)
- Kenyan buyer guidance stresses comparing renewal prices rather than intro prices. — [Business Radar KE](https://businessradar.co.ke/ai-website-builder-kenya/)

### Inferences
- **Honest launch offer for Gojoline:** a badge such as "Launch price · until 30 Jan 2027" with a real fixed end date (no resetting timer). Strike through only a price that was actually charged or will be charged after the date ("499 → 349 Birr for your first 3 months, then 499"). State the renewal price on the card. A static date beats a ticking countdown on slow connections (no JS timer) and is easier to read in Amharic.
- Avoid Hostinger-style 48-month amortized "per month" headlines. They conflict with "money as integer minor units, shown as charged" and would confuse owners who pay by manual transfer.
- "2 months free" for yearly is a structural, permanent discount. Present it as a plain fact on the toggle, not as a promotion.

### Gaps
- No Ethiopian consumer-protection rules on online price display were researched.
- The 2025 deceptive.design article's details on FTC countdown enforcement were not fetched or verified.
