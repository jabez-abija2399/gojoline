import { readFileSync } from "node:fs";
import { join } from "node:path";
import { costNanoUsd } from "./pricing";
import { textBlock, toolUseBlock } from "./fake";
import type { LLMProvider, LLMRequest, LLMResponse } from "./types";

/**
 * Deterministic stand-in used by e2e tests (E2E=1). Renames the site to the owner's message
 * (adding orders, bookings, reviews or a hero photo for "with orders", "with bookings", "with
 * reviews", "with a photo", or the owner's own photo for "Use my photo “name.webp”"),
 * or writes a broken file when the message contains "break it", answers with markdown for
 * "telegram", asks a question (no change) for "question", and takes 1.5 s for "slowly" (6 s for "take your time"), so UI paths can be tested
 * without spending money.
 */
/** The format example with the starter's own theme in place of the placeholders. */
function withStarterLook(example: string): string {
  try {
    const starter = JSON.parse(readFileSync(join(process.cwd(), "templates", "site", "src", "site.json"), "utf8")) as { theme: unknown };
    return JSON.stringify({ ...(JSON.parse(example) as object), theme: starter.theme }, null, 2);
  } catch {
    return example;
  }
}

/**
 * The site with ordering on (delivery too), a Telegram handle to send orders to and a "How to pay"
 * section (Telebirr), for the orders e2e.
 */
function withOrdering(json: string, on: boolean): string {
  if (!on) return json;
  try {
    const site = JSON.parse(json) as { business?: Record<string, unknown>; pages?: { path: string; sections: unknown[] }[] };
    const pay = { type: "pay", id: "pay", heading: { en: "How to pay", am: "እንዴት እንደሚከፍሉ" }, methods: [{ kind: "telebirr", account: "0911 223 344", holder: { en: "Bole Buna", am: "ቦሌ ቡና" } }] };
    const pages = (site.pages ?? []).map((p) => (p.path === "/" ? { ...p, sections: [...p.sections, pay] } : p));
    return JSON.stringify({ ...site, pages, business: { ...site.business, telegram: "@bolebuna_orders" }, ordering: { enabled: true, delivery: true } }, null, 2);
  } catch {
    return json;
  }
}

/** A booking section (a haircut and braids) and a Telegram handle, for the bookings e2e. */
function withBookings(json: string, on: boolean): string {
  if (!on) return json;
  try {
    const site = JSON.parse(json) as { business?: Record<string, unknown>; pages?: { path: string; sections: unknown[] }[] };
    const booking = {
      type: "booking",
      heading: { en: "Book a time", am: "ቀጠሮ ይያዙ" },
      intro: { en: "Choose a service and a free time.", am: "አገልግሎትና ክፍት ሰዓት ይምረጡ።" },
      services: [
        { name: { en: "Haircut", am: "ጸጉር ቆረጣ" }, duration: 30, price: { amountMinor: 30000, currency: "ETB" } },
        { name: { en: "Braids", am: "ሹሩባ" }, duration: 120 },
      ],
    };
    const pages = (site.pages ?? []).map((p) => (p.path === "/" ? { ...p, sections: [...p.sections.slice(0, -1), booking, ...p.sections.slice(-1)] } : p));
    return JSON.stringify({ ...site, pages, business: { ...site.business, telegram: "@selam_salon_book" } }, null, 2);
  } catch {
    return json;
  }
}

/** A customer reviews section (no reviews in it: those come from customers), for the reviews e2e. */
function withReviewsSection(json: string, on: boolean): string {
  if (!on) return json;
  try {
    const site = JSON.parse(json) as { pages?: { path: string; sections: unknown[] }[] };
    const reviews = { type: "reviews", heading: { en: "What our customers say", am: "ደንበኞቻችን የሚሉት" } };
    const pages = (site.pages ?? []).map((p) => (p.path === "/" ? { ...p, sections: [...p.sections.slice(0, -1), reviews, ...p.sections.slice(-1)] } : p));
    return JSON.stringify({ ...site, pages }, null, 2);
  } catch {
    return json;
  }
}

/**
 * A photo on the home hero, so the published site gets a showcase photo card: a library one for
 * "with a photo", the owner's own (`/images/…`) for "Use my photo" (the home page's real sites e2e).
 */
function withHeroPhoto(json: string, src: string | null): string {
  if (!src) return json;
  try {
    const site = JSON.parse(json) as { pages?: { path: string; sections: { type?: string }[] }[] };
    const photo = { src, alt: { en: "Inside the business", am: "የንግዱ ውስጥ" } };
    const pages = (site.pages ?? []).map((p) => (p.path === "/" ? { ...p, sections: p.sections.map((s) => (s.type === "hero" ? { ...s, image: photo } : s)) } : p));
    return JSON.stringify({ ...site, pages }, null, 2);
  } catch {
    return json;
  }
}

export class DemoLLMProvider implements LLMProvider {
  async complete(req: LLMRequest): Promise<LLMResponse> {
    const last = req.messages.at(-1);
    const lastText = typeof last?.content === "string" ? last.content : "";
    const isToolResult = Array.isArray(last?.content) && last.content.some((c) => c.type === "tool_result");
    const owner = /<owner_message>\n([\s\S]*?)\n<\/owner_message>/.exec(lastText)?.[1] ?? "";
    // A brand-new site sends the starter only as a format example; the demo writes from it.
    const example = /<format_example>\n([\s\S]*?)\n<\/format_example>/.exec(lastText)?.[1];
    // The example's look is left as placeholders for the agent to choose; the demo, which can't
    // choose, takes the starter's own valid look, as a real first build always sets one.
    const current = /<current_site_json>\n([\s\S]*?)\n<\/current_site_json>/.exec(lastText)?.[1] ?? (example ? withStarterLook(example) : "");
    const isNew = lastText.includes("<new_site/>");

    let content;
    if (isToolResult || !owner) {
      content = [textBlock("Done. I updated your site.")];
    } else if (owner.toLowerCase().includes("question")) {
      content = [textBlock("What is your business called?")];
    } else if (owner.toLowerCase().includes("telegram")) {
      // A reply with a little markdown, as the real model writes them.
      content = [textBlock("To add Telegram I need:\n- **Your Telegram username**\n- *Your phone number*")];
    } else if (owner.toLowerCase().includes("break it")) {
      content = [toolUseBlock("write_file", { path: "src/site.json", content: "BROKEN" }), toolUseBlock("run_build", {})];
    } else {
      // "with orders" also turns ordering on (with delivery and a Telegram handle), for the orders e2e.
      const orders = /\bwith orders\b/i.test(owner);
      // "with bookings" adds a booking section, for the bookings e2e.
      const bookings = /\bwith bookings\b/i.test(owner);
      // "with reviews" adds a customer reviews section, for the reviews e2e.
      const reviews = /\bwith reviews\b/i.test(owner);
      // "with a photo" puts a library photo on the home hero; "Use my photo “x.webp”" the owner's own.
      const own = /Use my photo \u201c([a-z0-9-]{1,60}\.webp)\u201d/.exec(owner)?.[1];
      const photo = own ? `/images/${own}` : /\bwith a photo\b/i.test(owner) ? "/stock/cafe-about-roasted-beans-pan.webp" : null;
      const name = owner
        .replace(/Use my photo \u201c[^\u201d]*\u201d\s*/, "")
        .replace(/\s*with (orders|bookings|reviews|a photo)\b/i, "")
        .replace(/["\\\n]/g, "")
        .slice(0, 40);
      const match = /"name": \{\s*"en": "([^"]*)"/.exec(current);
      // "slowly" also writes a working note first, as the real model does between tool calls:
      // e2e checks it never reaches the owner's screen.
      const note = /\bslowly\b/i.test(owner) ? [textBlock("Primary #B85C7A (contrast vs #FCF7F6 is 4.9:1).")] : [];
      // A new site is written whole (as the real model does), an existing one edited in place.
      content = match && isNew
        ? [...note, toolUseBlock("write_file", { path: "src/site.json", content: withHeroPhoto(withReviewsSection(withBookings(withOrdering(current.replace(match[0], match[0].replace(match[1]!, name)), orders), bookings), reviews), photo) }), toolUseBlock("run_build", {})]
        : match && photo
        ? [...note, toolUseBlock("write_file", { path: "src/site.json", content: withHeroPhoto(current.replace(match[0], match[0].replace(match[1]!, name)), photo) }), toolUseBlock("run_build", {})]
        : match
        ? [...note, toolUseBlock("search_replace", { path: "src/site.json", old_string: match[0], new_string: match[0].replace(match[1]!, name) }), toolUseBlock("run_build", {})]
        : [textBlock("I could not find the site name.")];
    }
    // Reports its blocks like a streamed reply, so the progress card moves in e2e too.
    for (const block of content) {
      if (block.type === "text") {
        req.onBlockStart?.({ type: "text" });
        req.onText?.(block.text);
      } else if (block.type === "tool_use") {
        req.onBlockStart?.({ type: "tool_use", name: block.name });
        req.onToolInput?.(JSON.stringify(block.input));
      }
    }
    // "slowly" holds the tool turn for a moment, so e2e can see the progress card move.
    // "take your time" holds it long enough to check the first-build placeholder (axe, layout).
    const pause = /take your time/i.test(owner) ? 6000 : /\bslowly\b/i.test(owner) ? 1500 : 0;
    if (pause && !isToolResult) await new Promise((r) => setTimeout(r, pause));
    const usage = { inputTokens: 100, outputTokens: 20, cacheReadTokens: 0, cacheWriteTokens: 0 };
    return {
      content,
      stopReason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn",
      model: req.model,
      usage,
      costNanoUsd: costNanoUsd(req.model, usage),
      durationMs: 5,
      firstTokenMs: 5,
    };
  }
}
