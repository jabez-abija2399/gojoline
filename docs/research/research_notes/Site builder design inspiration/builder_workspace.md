# AI builder workspace and onboarding (chat + preview), as of Dec 2026

Scope: in-product UX of chat-to-website/app builders (Durable, Wix Harmony, Squarespace Blueprint, Hostinger, Framer, 10Web, Lovable, Bolt, v0, Replit, Gamma). Fit notes for Gojoline (Amharic/English, 360 px phones, slow connections, paid "changes") are under Inferences. Research budget was about 17 tool calls; Framer AI and 10Web had no usable current sources (see Gaps).

## 1. First-run onboarding: how business info is collected, time to first result

### Takeaway
Products aimed at small businesses ask very little: about three fields, or a short guided chat. They generate in seconds, and often before sign-up. Developer tools (Lovable, Bolt, v0, Replit) use one free-text prompt. Gamma and Wix put a review step (an outline or profile) before the expensive generation. That step lets the user fix direction cheaply.

### Cited Findings
- Durable: asks business type, business name and location, then generates a site in about 30 seconds. You can generate before signing up, and an account is required only to customize. — [TechRadar Durable review](https://www.techradar.com/pro/software-services/durable). The byline says "last updated 29 May 2024" while the page is titled 2026, so treat it as possibly outdated. Durable's own site now centres on the "Dru" chat assistant and on building from an existing website link — [Durable website builder](https://durable.com/website-builder)
- Hostinger AI Builder: asks for brand name, website type and a description. A reviewer timed generation at 19 seconds. It now has "Agentic" and "Manual" modes (formerly Horizons), and the naming has shifted during 2026. — [BloggersPassion Hostinger AI review 2026](https://bloggerspassion.com/best-web-hosting/hostinger-ai-builder-review/); [WebsiteBuilderExpert Hostinger review](https://websitebuilderexpert.com/website-builders/hostinger-website-builder-review)
- Wix Harmony (launched 21 Jan 2026) has a three-stage flow. (1) The Aria chat asks business questions, and "As you respond, Aria fills out your Site Profile on the left side of the page." Then come suggested apps as checkboxes, and choosing a domain or "Skip for now". (2) On "Design Site", Aria proposes an editable description, and the user can add colours/style, then press "Generate Site". Templates are offered as an alternative. (3) Aria generates pages, layouts, colours, copy and images, then opens a live preview in the editor. No timing is given. — [Wix Help: Creating a site with AI](https://support.wix.com/en/article/wix-harmony-editor-creating-a-site-with-ai); [Wix press release](https://www.wix.com/press-room/home/post/wix-launches-wix-harmony-the-ai-website-builder-that-merges-human-and-artificial-intelligence-rein)
- Squarespace Blueprint is a guided questionnaire: category, site goals, name, brand personality (e.g. Professional/Friendly/Playful, which drives palettes and copy tone), and visual preferences. It asks follow-up questions if the input is incomplete, and personality can be changed later to regenerate copy. — [WebsiteBuilderExpert Blueprint](https://www.websitebuilderexpert.com/website-builders/squarespace-blueprint-ai/); [Squarespace blog](https://www.squarespace.com/blog/blueprint-ai-website-builder)
- Gamma: prompt or starter example, then review the generated outline, then watch the deck build in real time. Gamma says reordering an outline is far easier than reworking finished slides, and the outline step avoids spending credits on a rebuild. Its agent asks about goal, audience and priorities when a prompt is thin. — [Supademo Gamma flow](https://supademo.com/user-flow-examples/gamma); [Gamma guide](https://gamma.app/explore/content/guides/how-to-get-the-most-out-of-gammas-ai-workflow); [MindStudio](https://www.mindstudio.ai/blog/how-to-use-gamma-ai-business-presentations)
- Gamma attributes its AI pivot to activation: "the whole reason we focused on AI was to solve our activation rate problem". Blank-page users needed an idea, an outline and confidence. — [Sacra on Gamma](https://sacra.com/chat/h/59362744-1273-45cb-b9d0-fc99d6db1b2b/)
- Lovable: a chat that will create or edit a project shows a card first. Plan mode (1 credit/message) lets users discuss before building. — [Lovable credits & usage](https://docs.lovable.dev/introduction/credits-and-usage)
- Bolt: "Discussion mode" (Plan mode in Bolt Agent) lets users brainstorm without generating code, and uses far fewer tokens than Build. — [Bolt discussion mode](https://support.bolt.new/docs/discussion-mode)

### Inferences
- For non-technical owners, the strongest pattern is the "Wix profile card" combined with the "Durable/Hostinger 3 fields". The chat feels conversational, but the AI fills visible structured fields: name, type of business, location/area, phone/WhatsApp, and personality. The owner can see and fix those fields at a glance, which is easier than re-reading chat in a second language.
- A cheap "here is my plan for your site" card (the Gamma outline, the Wix editable description) before spending the first paid "change" reduces wasted credits and lets owners correct misunderstood Amharic input before generation.
- Generate before sign-up (Durable) shortens time-to-wow. For Gojoline, consider letting the first preview render before asking for phone verification, while publish stays behind verification (needed for abuse protection anyway).
- A personality chip set (Squarespace) is a low-literacy-friendly way to capture style. Three or four big tappable chips with sample swatches work at 360 px.

### Gaps
- Framer AI and 10Web current (2026) onboarding: no reliable current source was fetched.
- Replit Agent's current first-run flow and time-to-first-result were not verified.
- No source gave measured time-to-first-preview for Wix Harmony or Squarespace Blueprint.

## 2. Progress feedback while the AI builds

### Takeaway
Documented patterns are streaming text, a structured profile or outline filling in, and real-time build-up of the artifact. Official docs rarely describe progress UIs in detail. The useful 2026 additions are long-task check-ins tied to credit spend (Lovable) and "notify me when ready" push notifications on mobile (Lovable, v0).

### Cited Findings
- Gamma shows the presentation building in real time after outline approval. — [Supademo Gamma flow](https://supademo.com/user-flow-examples/gamma)
- Wix: during the chat, the Site Profile fills in live on the left. No progress bar for generation is documented. — [Wix Help](https://support.wix.com/en/article/wix-harmony-editor-creating-a-site-with-ai)
- v0 iOS: assistant text fades in word by word, with at most 4 concurrent animations so the UI stays responsive. The view does NOT autoscroll during streaming and offers a jump-to-end button. Content already seen is not re-animated. The app uses an "optimistic-placeholder" message while a reply is pending. — [Vercel: How we built the v0 iOS app](https://vercel.com/blog/how-we-built-the-v0-ios-app)
- Lovable: a Build-mode message pauses when it crosses a credit threshold (20 credits by default), with the options continue / change level / finish up. It also pauses if it may drain the balance before refill. — [Lovable credits & usage](https://docs.lovable.dev/introduction/credits-and-usage)
- Lovable mobile app: opt-in notifications when a build is ready or needs input, and tapping one opens the relevant screen. — [Lovable mobile app docs](https://docs.lovable.dev/integrations/lovable-mobile-app)
- v0 iOS also sends completion notifications (third-party summary). — [createwith.com](https://www.createwith.com/tool/v0/updates/v0-for-ios-brings-ai-web-app-building-to-iphone)
- Bolt: you cannot restore a version while a prompt is processing. You must stop it or wait, and prompts can be queued and paused. — [Bolt rollback docs](https://support.bolt.new/building/using-bolt/rollback-backup)

### Inferences
- On slow Ethiopian connections, streaming a full preview iframe is costly. A narrated step list in plain language is cheaper and more robust, for example "Writing your welcome text… Choosing colours… Adding your menu…" (localized, few bytes) with the preview swapped in once at the end. Use a placeholder message immediately (the v0 pattern) so the tap feels acknowledged.
- "We'll notify you when it's ready" fits users who leave the app on flaky networks. A Telegram bot message (@gojoline_bot) is the natural Ethiopian equivalent of push notifications.
- Allow a "Stop" action during a build, and keep undo/restore disabled while building, with an explanation (Bolt rule).

### Gaps
- No primary documentation found for Bolt's, v0's or Durable's in-build step lists or time estimates. Whether any product shows an ETA is unverified.

## 3. Chat + preview layout (desktop and mobile) and chat vs click-to-edit

### Takeaway
On desktop, chat and preview sit side by side. On phones, the leading products (Lovable app, v0 iOS) show one pane at a time: Lovable swipes between chat and preview. Direct manipulation (select element, inline text edit) is hidden on small screens in Lovable. Hybrid "AI + visual editor" is the 2026 positioning of Wix Harmony, which has element-level "Ask Aria".

### Cited Findings
- Lovable mobile: designed for one-handed use. Inside a project you swipe left/right between project chat and live preview, while on desktop they sit side by side. Input supports voice dictation with a live waveform (ElevenLabs transcription) and camera photo attachments. — [Lovable mobile app docs](https://docs.lovable.dev/integrations/lovable-mobile-app)
- Lovable mobile limits: the preview toolbar (element selection, annotations, inline text editing) is hidden on small screens, and a comments button replaces it. There is no offline mode. — [Lovable mobile app docs](https://docs.lovable.dev/integrations/lovable-mobile-app)
- Lovable web preview has a device toggle (Desktop/Tablet/Mobile) and "open in new tab". — [Lovable preview docs](https://docs.lovable.dev/features/projects/preview)
- v0 iOS: a floating composer over content. Content shifts up as the input grows only if the user is at the bottom. Swipe-up on the input focuses the keyboard (added because testers tried it). Images and files can be pasted, and long pasted text becomes an attachment. — [Vercel blog](https://vercel.com/blog/how-we-built-the-v0-ios-app)
- Wix Harmony: Aria is the general chat. A separate "Ask Aria" button on the element action bar gives suggestions for the selected text, image or section. Users can edit manually or ask Aria. — [Wix Help: Working with Aria](https://support.wix.com/en/article/wix-harmony-editor-working-with-aria); [TechRadar on Harmony](https://www.techradar.com/pro/website-building/wix-launches-harmony-a-hybrid-approach-to-vibe-coding-and-visual-design)
- Lovable: selecting elements in the preview counts as standard build usage, with credits. Inline text edits are free for 100 edits, then charged. Older "Visual edits" docs said they were free within a daily cap and are superseded by the preview toolbar. — [Lovable preview toolbar](https://docs.lovable.dev/features/preview-toolbar); [Lovable design (older)](https://docs.lovable.dev/features/design)
- Replit visual editor: simple edits (text, colour, spacing) update source directly without AI credits. — [Replit visual editor](https://docs.replit.com/replitai/visual-editor)
- Durable: a per-section "Regenerate" button, plus direct text editing and drag-and-drop. — [TechRadar Durable](https://www.techradar.com/pro/software-services/durable)

### Inferences
- At 360 px, use one pane at a time with a persistent two-segment toggle ("Chat | Preview"), plus swipe as a shortcut, not the only path. Swipe-only is undiscoverable for beginners. Keep the composer pinned at the bottom with photo and mic buttons.
- Free direct text edits (Replit model) are a strong trust builder for paying users: fixing a typo in a phone number should never cost a "change". Tap-a-section-then-describe (Wix "Ask Aria" on an element) scopes AI changes and reduces misfires. On phones a bottom sheet works better than a floating toolbar.
- Voice input is highly relevant for Amharic users who type slowly on phone keyboards. It depends on Amharic speech-to-text quality, which is unverified.

### Gaps
- No source documented Bolt's or Replit's mobile layout. Durable and Hostinger mobile editor UX were not documented.
- No user research found on swipe vs tab discoverability in these tools.

## 4. Versions, undo, restore, "try another look"

### Takeaway
Lovable has the most documented model: every AI change is an automatic version, previews are read-only, revert needs confirmation, there are bookmarks for known-good states, and "Revert and resend" edits a past prompt. Reverting is free, but credits spent are not refunded (Lovable). Bolt says restore costs no tokens. "Try another look" exists mostly as per-section regenerate (Durable) and personality switching (Squarespace).

### Cited Findings
- Lovable: there is no save button, and every change creates a version. The History panel opens from the top-bar toggle or the menu next to the chat input, with History and Bookmarks tabs. Clicking a version opens a read-only snapshot with "Back to latest". The live version shows a "Published" badge. Each version has "Go to message in chat". — [Lovable history docs](https://docs.lovable.dev/features/projects/history)
- Lovable revert: a confirmation shows the version date. It is all-or-nothing per version, and partial undo is done by asking in chat. Very old versions are previewable but not restorable. Reverting does not refund credits. Users can bookmark from a change's activity card in chat before big changes. — [Lovable history docs](https://docs.lovable.dev/features/projects/history)
- Bolt: version history preview + restore, without consuming tokens. Restore is blocked while a prompt is processing. — [Bolt rollback](https://support.bolt.new/building/using-bolt/rollback-backup); [Bolt discussion mode](https://support.bolt.new/docs/discussion-mode)
- Replit: Agent-created checkpoints are listed in the Agent tab with rollback options. — [Replit checkpoints](https://docs.replit.com/core-concepts/agent/checkpoints-and-rollbacks)
- Durable: "Regenerate" creates new content/images for one section. — [TechRadar Durable](https://www.techradar.com/pro/software-services/durable)
- Squarespace: users can re-generate pre-filled copy or update brand personality later. — [WebsiteBuilderExpert Blueprint](https://www.websitebuilderexpert.com/website-builders/squarespace-blueprint-ai/)

### Inferences
- For beginners, put a one-tap "Undo last change" in the chat right under each AI change card (with a thumbnail), and keep a full history list secondary. Mark the published version clearly ("This is what customers see").
- Making undo free and saying so on the undo control ("Undo is free") addresses the strongest complaint pattern (section 8).
- "Try another look" should be a bounded, clearly priced action (for example 1 change for a full restyle with the same content), ideally showing 2–3 thumbnails to pick from. No source documents a multi-variant picker in these builders, so this is untested here.

### Gaps
- No source found for v0's or Wix Harmony's version-history UX, or for Durable's undo.

## 5. Credits/usage display, warnings, upsell

### Takeaway
Lovable shows a credit bar and per-message "Credits used", and adds check-ins before costly or balance-draining runs. Pre-send cost previews are generally absent; costs show after the run. Effort-based pricing (Replit) caused trust problems. The main complaint across tools is credits spent on the AI fixing its own errors.

### Cited Findings
- Lovable: a credit bar in the workspace menu that empties as credits are used. A daily free chat allowance is shown as a percentage. Each reply's "More options" shows "Credits used". There is no general pre-send cost preview for Build messages. Illustrative costs: a style change is about 0.5 credits, a landing page with images about 2. Free: 5 daily build credits, capped at 30/month. — [Lovable credits & usage](https://docs.lovable.dev/introduction/credits-and-usage)
- Lovable at zero: a running message pauses, and the user can add credits or let it wrap up. Pro users can buy one-time top-ups or auto top-up. — [Lovable credits & usage](https://docs.lovable.dev/introduction/credits-and-usage); [Lovable out of credits](https://docs.lovable.dev/introduction/out-of-credits)
- Lovable credit bar segments are coloured by credit type, with hover tooltips. — [Lovable plans & credits](https://docs.lovable.dev/introduction/plans-and-credits.md)
- Replit effort-based pricing (June 2025): simple changes yield a single checkpoint "typically under $0.25". Replit's recap admits the rollout "did not meet its standards" and gave refunds plus $10 credits. Plan Mode can incur charges without a visible checkpoint. — [Replit effort-based pricing](https://replit.com/blog/effort-based-pricing); [Replit recap](https://replit.com/blog/effort-based-pricing-recap); [Replit AI billing](https://docs.replit.com/billing/ai-billing)
- Durable: free plan has about 10 AI chat messages/month (one review). The paid "Launch" tier adds 1,000 chat messages and 50 image generations. Sources conflict. — [Tooltester Durable](https://www.tooltester.com/en/reviews/durable/); [itechguides](https://www.itechguides.com/durable-review-fast-setup-but-are-the-limits-worth-it-2026/)
- Gamma: editing after generation doesn't consume credits, and only generation does. — [MindStudio](https://www.mindstudio.ai/blog/how-to-use-gamma-ai-business-presentations)

### Inferences
- Gojoline's "changes" unit is simpler than variable credits: one request is one change. This is an advantage. Show "This will use 1 change · 7 left" on the send button or as a hint before sending, which is something the leaders lack. Never charge for undo, direct text edits, chat questions, or automatic fixes of the AI's own build errors (the auto-fix cap of 3 is internal and free to the user).
- A fixed-size counter ("7 changes left") is easier than a draining bar for low-numeracy and bilingual users. Use Ethiopic or Arabic numerals per locale preference, and write top-up prices in Birr.
- Upsell at natural moments: when changes run out (with a clear "Buy 20 changes for X Birr" and a manual-payment path), and at publish for custom domains. Avoid nagging banners during building.

### Gaps
- No primary-source description of v0, Bolt or Wix Harmony credit meters in the UI was fetched.
- No user research found quantifying "warn before spend" effects.

## 6. Publish flow: address, checks, "live" moment, sharing

### Takeaway
Publishing is usually a top-right "Publish/Go live" button. Free tiers publish to a platform subdomain, and custom domains are upsold. Hostinger's post-publish popup is the best share pattern found: copy link, social, a QR code to view on mobile, and a downloadable QR. No major builder found offers native WhatsApp/Telegram share buttons.

### Cited Findings
- Hostinger: the "Go live" button (top-right) opens options including a view-on-mobile QR code, social posting, copy link and a downloadable QR code. Its help page warns that unpublished sites may show 404/SSL errors. — [Hostinger publish help](https://www.hostinger.com/support/6475340-hostinger-website-builder-how-to-publish-a-website/)
- Wuilt (MENA builder): post-publish share to social, copy link, download QR. — [Wuilt help](https://help.wuilt.com/en/help-center/share-on-social-media-after-publish-or-get-a-qr-code)
- Wix Harmony: domain choice comes early in onboarding with "Skip for now". After generation, the editor shows "tools for launch preparation" (connect domain, keep editing). — [Wix Help](https://support.wix.com/en/article/wix-harmony-editor-creating-a-site-with-ai)
- Durable: free plan publishes to a Durable subdomain with Durable branding. Custom domain is on paid plans, and changes wait on the canvas until published. — [Durable website builder](https://durable.com/website-builder); [TechRadar Durable](https://www.techradar.com/pro/software-services/durable)
- Lovable marks the published version in history with a "Published" badge. — [Lovable history](https://docs.lovable.dev/features/projects/history)

### Inferences
- For Ethiopia: suggest the subdomain from the business name (transliterated to Latin for the URL, with an availability check inline), then show a pre-publish checklist (phone number present, contact works, photos uploaded, content check passed). End with a full-screen "Your site is live" card: big address, Copy, Share to Telegram and WhatsApp (deep links `https://t.me/share/url?url=` and `https://wa.me/?text=`), the native share sheet (Web Share API), and a QR code to print for the shop counter. QR is especially useful offline and in physical shops.
- Separate "draft" from "live" clearly (the Durable/Lovable pattern): after edits, show "You have changes customers can't see yet · Publish".

### Gaps
- No source on pre-publish quality/abuse checks UI in consumer builders. The "live moment" celebration screens of Durable, Wix and Framer were not documented in fetched sources.

## 7. Empty states, errors, help, suggested prompts

### Takeaway
Documented help patterns are: starter examples (Gamma), AI asking clarifying questions when input is thin (Gamma, Squarespace), plan/discussion modes for questions without building (Lovable, Bolt), and caveats that AI output may be inaccurate (Wix). Concrete documentation of chip sets or error copy was sparse.

### Cited Findings
- Gamma offers "starter example" prompts at creation and asks about goal/audience when prompts are thin. — [Supademo Gamma](https://supademo.com/user-flow-examples/gamma); [Gamma guide](https://gamma.app/explore/content/guides/how-to-get-the-most-out-of-gammas-ai-workflow)
- Wix support warns that Aria can produce unexpected or inaccurate output and that users should review before publishing. — [Wix Help: Working with Aria](https://support.wix.com/en/article/wix-harmony-editor-working-with-aria)
- Bolt Discussion/Plan mode is for questions without code changes, with lower token cost. — [Bolt discussion mode](https://support.bolt.new/docs/discussion-mode)
- Lovable: chat replies cost a fraction of a credit, and Plan mode costs 1 credit/message. — [Lovable credits & usage](https://docs.lovable.dev/introduction/credits-and-usage)

### Inferences
- Use context-aware chips under the composer in both languages, for example "Add my menu/prices", "Change colours", "Add a photo", "Add opening hours", "Make text bigger". Chips cut typing in Amharic and teach what is possible. Questions ("How do I…?") should be free and never counted as a change.
- Error states should say what happened, that no change was charged, and offer one button (Try again / Undo). Never show stack traces or build logs to owners.

### Gaps
- No primary source on Durable/Hostinger/Wix suggested-prompt chips or error copy.

## 8. What confuses or frustrates beginners (reviews)

### Takeaway
The dominant complaint is paying for the AI's mistakes: credit burn in fix-loops with no warning, and no refund on revert. Others are unpredictable variable pricing and thin human support. Small-business builders are criticized for limited customization and inaccurate AI content.

### Cited Findings
- Bolt Trustpilot: "millions of tokens" on one auth bug, most tokens spent fixing platform-generated errors, no warning while the meter drains. — [Trustpilot Bolt](https://www.trustpilot.com/review/bolt.new?page=8)
- Lovable Trustpilot: fix → security check → new errors cycle until free credits ran out. Support replied "We do not grant credits for multiple iterations". Users report "zero human support". — [Trustpilot Lovable](https://www.trustpilot.com/review/lovable.dev?page=1); [Lovable FAQ unexpected usage](https://lovable.dev/faq/credits/unexpected-usage)
- Lovable: reverting doesn't restore credits. — [Lovable history](https://docs.lovable.dev/features/projects/history)
- Replit's effort-based pricing rollout required refunds and an apology. — [Replit recap](https://replit.com/blog/effort-based-pricing-recap)
- Durable: limited customization, AI content "may not always be accurate", pricing steep for small businesses. — [TechRadar Durable](https://www.techradar.com/pro/software-services/durable)
- Hostinger: one reviewer praised the cohesive output, another found "limited flexibility and manual work, despite AI". — [BloggersPassion](https://bloggerspassion.com/best-web-hosting/hostinger-ai-builder-review/)

### Inferences
- Gojoline's trust promise should be explicit in the UI: one change per request, no charge for failed builds, undo or questions, and a visible human help path (Telegram support). This directly targets the top complaint.
- Have the AI echo back what it changed in one plain sentence per change ("I changed the phone number to…"), so non-technical owners can verify without inspecting the page.

### Gaps
- Trustpilot reviews are anecdotal, largely developer/prosumer, and partly from 2025. No beginner-specific or African/Ethiopian user research on AI builders was found.
