# Agent eval results

## 2026-12-01 · custom sections pilot (`evals/custom.eval.ts`) · claude-opus-5-5, effort medium

**Cost of an edit with a special section, kept apart from ordinary edits:** the writer alone costs $0.036–0.135 per section (mean $0.059–0.074 over the runs below; a cold prompt cache or a second try is the high end), and the builder agent's own turns around it (deciding to call the tool, the reply) add about $0.03, like any edit. So **an edit that adds a special section costs about $0.07–0.18**, against the PRD's $0.03 per edit: two to six times an ordinary edit. During the pilot this is measured per try in `custom_section_attempts` (`scripts/custom-sections.mts`); before opening it to owners, charge such a request as a large one (or a separate price) so credits keep paying for it.

The `write_custom_section` writer alone (no builder agent around it), real checks and a real template build (`npm run build` in a temp copy). Six requests no standard section fits: a café strength picker (en+am), a boutique size guide with a cm/inch toggle (en), a clinic checklist kept while browsing (am), a school fee calculator with a sibling discount (en+am), a trek itinerary to flip through (en), salon packages side by side (am).

| Run | Passed | First try | Mean cost per section | Range | Mean seconds |
|---|---|---|---|---|---|
| 1 (first 3 cases) | 3/3 | 3/3 | $0.046 | $0.035–0.063 (first one wrote the cache) | 23 |
| 2 (all 6) | 6/6 | 3/6 | $0.074 | $0.038–0.153 | 38 |
| 3 (all 6, after the fixes below) | 6/6 | 5/6 | $0.059 | $0.036–0.114 (first one wrote the cache) | 31 |
| 4 (all 6, the hardened allowlist checker and design vocabulary) | 6/6 | 5/6 | $0.067 | $0.039–0.135 (first one wrote the cache) | 32 |
| 5 (all 6, free names an allowlist, no loops, 6,000-token / 60 s calls) | 6/6 | 3/6 | $0.087 | $0.044–0.172 | 37 |
| 6 (all 6, after the rules below) | 6/6 | 5/6 | $0.066 | $0.041–0.142 | 31 |
| 7 (all 6, typed outputs, runtime guard, bounded prerender) | 6/6 | 4/6 | $0.078 | $0.047–0.150 | 41 |
| 8 (all 6, independent review: no SVG geometry, wordless allowlist, text() objects, no in-place changes) | 6/6 | 5/6 | $0.071 | $0.038–0.156 | 31 |
| 9 (all 6, pre-merge review: no data-driven looks in loops, whole-text numbers, 6 shapes) | 5/6 | 3/6 | $0.093 | $0.042–0.180 | 37 |
| 10 (all 6, after allowing ticked lists that start empty) | 6/6 | 3/6 | $0.100 | $0.041–0.175 | 42 |

Across runs 1–10 (57 sections): 56 built (the one miss was run 9's clinic checklist, before ticked lists were allowed), 39 on the first try (68%), at most 2 tries. A first-try pass with a warm cache costs $0.036–0.076 (1,700–3,700 output tokens, ~5,100 cached prompt tokens read); each extra try about doubles it. Code was 1.7–4.3 KB of source; its own chunk at most 1.1 KB gzip in a production build (the fee calculator), and the school site's page script stayed at 96 KB gzip.

What failed a first try, and what changed: `useRemembered("x", false)` typed its value as `false` (fixed in `custom-api.ts`: it widens to boolean); `list[i]` possibly undefined under `noUncheckedIndexedAccess` and a guessed `/stock/` photo name (both now in the writer's rules); in run 3, `<SectionTitle text={...}>` (a wrong prop: the build's type check caught it and the second try fixed it). No try was refused by the static checker in runs 1–3. Run 4, after the security review's much stricter checker (number-literal indexes, no casts, words only from content, links only written out or via ContentLink, the site's own classes): still 6/6 built and 5/6 first try; the one miss imported useId from the API module instead of react (the rules now say where it comes from). Run 5's misses: a `for` loop, a class string kept in a variable, `scope="col"` on a table header (now allowed: nobody reads it); the writer's rules now name the loops to use, that class names stay inside className, and the only built-ins. Run 6's one miss glued class names without a space; the check caught it and the second try fixed it. The largest answer was 4,060 output tokens (thinking included), under the 6,000 cap. Run 7, after the final security check's structural fixes (typed outputs: only content words, prices and numbers can be shown; the runtime guard; prerender in a bounded worker): no try failed the typed pass or the guard; the two misses were a component of the section's own (now allowed: declared in the file, followed like a call) and `.apply`. Run 8, after the independent review (no SVG paths, wordless allowlist for code-written text, `text()` an object only the template draws, no in-place changes, BusinessLink): the one miss was `.apply` again (the fee calculator); the second try fixed it. Run 9, after the pre-merge review (inside loops and helper components, looks may follow only a state condition; whole-text number check; 6 shapes): the clinic checklist styled ticked items from a list in state, which the new rule refused three times; run 10 allows membership in a list the visitor fills that starts empty (`done.includes(i)`), and every section built, but first-try passes fell to 3/6 (the misses: the looks rule twice, one with an icon name not written out, and `.apply`), so cost per section rose to about $0.10. Every section still built. The builder agent's own turns (deciding to call the tool, the reply) come on top, like any edit.

## 2026-11-17 · the recorded first build (`en-cafe-full`) · claude-opus-5-5, effort medium

Request: “Selam Coffee in Bole, Addis Ababa. We serve jebena buna, macchiato, fresh juice and breakfast, every day from 7 am to 9 pm. I want a menu with prices in Birr, a gallery, and customers should be able to book a table and reach us on Telegram.” No cost cap (the eval passes no budget), real Vercel Sandbox.

| Site languages | Cache | Turn 1 (write + build) | Turn 2 (reply) | Total | Model seconds |
|---|---|---|---|---|---|
| English | cold (28,608 tokens written) | $0.235 (4,576 out) | $0.032 | **$0.267** | 39 |
| English | warm | $0.091 (4,243 out) | $0.031 | **$0.122** | 35 |
| English | warm | $0.090 (4,213 out) | $0.031 | **$0.121** | 35 |
| English and Amharic | system prompt cached | $0.159 (6,671 out) | $0.043 | **$0.202** | 57 |
| English and Amharic | warm | $0.135 (6,465 out) | $0.043 | **$0.179** | 55 |

All built first try with hero, menu, gallery, booking form, contact, map and calls to action. A cold English and Amharic build is about $0.32 (the same tokens with the system prompt written to the cache). The first-build cap is now $0.75 by default (docs/DECISIONS.md, 2026-11-17).

## 2026-11-14 (later) · after moving content to `site.json` and locking code · 6-case subset

| Metric | Result |
| --- | --- |
| Success (cases that got a sandbox) | 4/4 first try; edits 4/4 |
| Median cost, first generation | $0.140 (JSON is more verbose than TS; starter now includes a booking form) |
| Median cost, edit | $0.034 |
| Median time to first preview | 41.5 s |
| Median time to first token | 6.9 s (first token is usually the tool call; the UI shows progress steps immediately) |

2 of 6 cases could not start: Vercel Sandbox Hobby plan allows 10 sandboxes at once (see ROADMAP "Blocked"). Not an agent failure.

Run with `npm run evals` (real model, real Vercel Sandboxes; costs money). Full outputs, including every generated `site.ts` for Amharic review, are saved in `evals/.runs/` (not committed).

## 2026-11-14 · claude-opus-5-5 (effort medium) · 30 cases (15 EN, 15 AM), 10 with a follow-up edit

| Metric | Result | Target (PRD) |
| --- | --- | --- |
| Build success on first try | **100%** (30/30) | ≥ 90% |
| Build success after auto-fix | **100%** | ≥ 98% |
| Edit success | **100%** (10/10) | – |
| Median cost, first generation | **$0.086** (max $0.122) | ≤ $0.50 |
| Median cost, edit | **$0.031** (range $0.023–0.052) | ≤ $0.03 ⚠️ |
| Median time to first preview | **34 s** (max 46 s) | ≤ 60 s |
| Amharic correct and natural | Not yet reviewed by a native speaker | ≥ 90% |
| Total run cost | $2.80 | – |

Both vague prompts ("I need a website", "ድረ-ገጽ እፈልጋለሁ") correctly got clarifying questions instead of an invented site.

Follow-ups from this run:
- Edit cost is just above target. Edits that used `write_file` cost the most ($0.04–0.05); the system prompt now requires `search_replace` for edits, and the sandbox now boots in parallel with the first model call. Re-run to confirm.
- Cache hits and time to first token are now recorded per case (`cacheHitRate`, `medianFirstTokenSeconds`); the live integration test already showed cache reads of ~8K tokens on every turn.
- Amharic review: give `evals/.runs/<latest>.json` to a native speaker and record the score here.

| Case | First try | Cost | Seconds | Edit | Edit cost |
|---|---|---|---|---|---|
| en-cafe | yes | $0.084 | 31 | yes | $0.025 |
| en-restaurant | yes | $0.094 | 36 | – | – |
| en-hotel | yes | $0.097 | 43 | yes | $0.023 |
| en-clinic | yes | $0.081 | 29 | – | – |
| en-school | yes | $0.095 | 35 | yes | $0.037 |
| en-shop | yes | $0.088 | 33 | – | – |
| en-church | yes | $0.086 | 32 | – | – |
| en-events | yes | $0.086 | 34 | yes | $0.043 |
| en-ngo | yes | $0.112 | 44 | – | – |
| en-realestate | yes | $0.090 | 35 | – | – |
| en-tour | yes | $0.107 | 42 | yes | $0.052 |
| en-salon | yes | $0.081 | 33 | – | – |
| en-garage | yes | $0.074 | 32 | – | – |
| en-bakery | yes | $0.096 | 36 | – | – |
| en-vague | yes (asked) | $0.004 | 6 | – | – |
| am-cafe | yes | $0.055 | 25 | yes | $0.024 |
| am-restaurant | yes | $0.076 | 33 | – | – |
| am-hotel | yes | $0.101 | 37 | yes | $0.041 |
| am-clinic | yes | $0.081 | 30 | – | – |
| am-school | yes | $0.079 | 31 | – | – |
| am-shop | yes | $0.078 | 28 | yes | $0.023 |
| am-mosque | yes | $0.074 | 29 | – | – |
| am-events | yes | $0.080 | 34 | – | – |
| am-ngo | yes | $0.094 | 34 | yes | $0.023 |
| am-realestate | yes | $0.093 | 36 | – | – |
| am-tour | yes | $0.122 | 46 | – | – |
| am-salon | yes | $0.078 | 30 | yes | $0.031 |
| am-tailor | yes | $0.089 | 34 | – | – |
| am-pharmacy | yes | $0.080 | 35 | – | – |
| am-vague | yes (asked) | $0.021 | 7 | – | – |

## 2026-11-15: edit cost with lower effort for edits

10 cases with an edit (5 EN, 5 AM), `claude-opus-5-5`, edits at effort "low" (first builds stay "medium").

| Metric | Before (effort medium) | After (edits at low) | Target |
|---|---|---|---|
| First try success | 100% | 100% | ≥ 90% |
| Edit success | 100% | 100% | |
| Median cost, first site | $0.122 | $0.089 | ≤ $0.50 |
| Median cost per edit | $0.0321 | **$0.0295** | ≤ $0.03 |

Edits: about half of the remaining cost is writing the site (~2.7k tokens) to the prompt cache; the rest is output. Still open: the Amharic quality score needs a native-speaker review of `evals/.runs/`.


## 2026-11-22: first builds from scratch, off-topic replies (on our own server)

4 cases, `claude-opus-5-5`, run on the production server with the Docker runner (the same builder customers use), first builds framed as the builder does them (`<new_site/>` with the starter only as a format example).

| Case | First try | Cost | Seconds | Follow-up | Follow-up cost |
|---|---|---|---|---|---|
| en-cafe | yes | $0.361 | 62 | edit: yes | $0.052 |
| am-clinic | yes | $0.339 | 62 | – | – |
| en-offtopic | yes | $0.146 | 61 | off-topic: answered, no edit | $0.028 |
| am-offtopic | yes | $0.127 | 49 | off-topic: answered, no edit | $0.029 |

| Metric | Result | Target |
|---|---|---|
| First try success | 100% | ≥ 90% |
| Starter leftovers ("Bole Buna House", "ቦሌ ቡና ቤት") | none in any site | none |
| Off-topic messages | 2/2 answered briefly, site unchanged | |
| Median cost, first site | $0.339 (was $0.089 on 2026-11-15) | ≤ $0.50 |
| Median seconds to preview | 62 | |
| Total | $1.08 | |

Off-topic replies, as sent:
- EN ("Who won the 2022 World Cup? And what's the capital of Australia?"): "I'm Gojoline's website assistant, so I can only help you build and change your Selam Coffee site. You could ask me to add your opening hours, or send me your prices so I can make a full menu."
- AM ("እኔ ማን ነኝ? የዛሬ ዜና ምንድን ነው?"): "ስለ እርስዎ የማውቀው ስለ ካፌዎ የነገሩኝን ብቻ ነው፤ ጀበና ካፌ፣ ካዛንቺስ። እኔ የጎጆላይን የድረ-ገጽ ረዳት ስለሆንኩ ዜና አላውቅም፤ የማግዘው ድረ-ገጽዎን በመሥራትና በመቀየር ብቻ ነው። የካፌውን የመክፈቻ ሰዓት ቢነግሩኝ ገጹ ላይ ልጨምረው እችላለሁ።"

To watch: a full first build now costs about 3–4× more than before (writing the whole site from scratch instead of editing the starter, and the larger rich sites with menus, galleries and maps). Still inside the $0.50 budget; the format example could move to a cached system block (noted 2026-11-20) to save part of it. The small first sites in the off-topic cases ($0.13–0.15) show the cost follows how much the owner asks for.
