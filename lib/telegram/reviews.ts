import type { PublicSite } from "@/lib/cloud/types";
import type { ProjectStore } from "@/lib/projects/types";
import type { RateLimiter } from "@/lib/rate-limit";
import { formatReviewNumber, parseReviewNumber } from "@/lib/reviews/status";
import type { TakeOffStart } from "@/lib/reviews/republish";
import type { Review, ReviewStore } from "@/lib/reviews/types";
import { initials } from "@/templates/site/src/lib/reviews";
import { escapeHtml, type TelegramClient } from "./client";
import { botText, fill } from "./messages";
import { reviewBotText } from "./review-messages";
import type { TelegramStore } from "./store";

type Lang = "en" | "am";
/** Customers' words, escaped and cut (by characters, so Ethiopic letters are never split). */
const cut = (v: string, n: number) => {
  const chars = Array.from(v);
  return escapeHtml(chars.slice(0, n).join("")) + (chars.length > n ? "…" : "");
};
const stars = (n: number | null) => (n ? `${"★".repeat(n)}${"☆".repeat(5 - n)} (${n}/5)` : "—");

/**
 * The review as the owner reads it in Telegram (the private contact included: the chat is the
 * owner's). The customer's words are labelled and quoted, so they can never pass for the bot's own.
 */
export function reviewSummary(r: Review, lang: Lang): string {
  const t = reviewBotText[lang];
  const out = [`${t.name}: ${cut(r.name ?? "—", 60)}`];
  if (r.initialsOnly && r.name) out.push(fill(t.shownAs, { name: cut(initials(r.name), 20) }));
  out.push(`${t.rating}: ${stars(r.rating)}`, `${t.review}:`, `<blockquote>${cut(r.text ?? "", 600)}</blockquote>`);
  if (r.contact) out.push(`${t.contact}: ${cut(r.contact, 120)}`);
  return out.join("\n");
}

export function newReviewAlert(r: Review, site: string, lang: Lang): string {
  const t = reviewBotText[lang];
  return [`<b>${fill(t.newReview, { number: r.number, site: cut(site || "—", 60) })}</b>`, reviewSummary(r, lang), "", fill(t.commands, { number: r.number })].join("\n");
}

/** Sends new reviews to the owner's linked chat (on plans with Telegram alerts). */
export class TelegramReviewNotifier {
  constructor(
    private store: TelegramStore,
    private client: TelegramClient,
    private projects: Pick<ProjectStore, "getProject">,
  ) {}

  async notify(event: "new" | "burst", review: Review, site: PublicSite): Promise<void> {
    const link = await this.store.byUser(site.ownerId);
    if (!link) return;
    const name = (await this.projects.getProject(site.ownerId, site.projectId))?.name ?? "";
    const t = reviewBotText[link.locale];
    const html = event === "new" ? newReviewAlert(review, name, link.locale) : fill(t.burst, { site: cut(name || "—", 60), number: review.number });
    await this.client.sendMessage(link.chatId, html);
  }
}

const ACTIONS = { approve: "approve", ok: "approve", hide: "hide" } as const;

/**
 * "/reviews" lists the chosen site's reviews waiting for the owner; "/review R-12" shows one;
 * "/review R-12 approve" (or hide) acts on the chosen site only. Approving runs the same content
 * checks as the dashboard; the review shows on the site after the next publish.
 */
export async function reviewCommand(
  deps: {
    reviews: ReviewStore;
    limiter: RateLimiter;
    checkText: (texts: string[], ctx: { userId: string; projectId: string }) => Promise<{ ok: boolean }>;
    /** Publishes the live version again without a hidden approved review (lib/reviews/republish.ts). */
    takeOff?: (ownerId: string, projectId: string) => Promise<TakeOffStart>;
    /** A second message, sent once it is known (how that publish went). */
    followUp?: (message: Promise<string>) => void;
  },
  owner: { userId: string; locale: Lang },
  sites: { active: { id: string; name: string }; all: { id: string; name: string }[] },
  command: "reviews" | "review",
  args: string,
): Promise<string> {
  const t = reviewBotText[owner.locale];
  const lang = owner.locale;
  if (command === "reviews") {
    const site = cut(sites.active.name || "—", 60);
    const list = await deps.reviews.list(owner.userId, sites.active.id, { statuses: ["pending"], limit: 15 });
    if (!list.length) return fill(t.listEmpty, { site });
    const rows = list.map((r) => `<code>${r.number}</code> · ${r.rating ? `${r.rating}★ · ` : ""}${cut(r.name ?? "—", 40)} · ${cut(r.text ?? "", 80)}`);
    return [fill(t.list, { site }), ...rows, "", t.listHelp].join("\n");
  }
  const words = args.trim().split(/\s+/).filter(Boolean);
  const seq = parseReviewNumber(words[0] ?? "");
  if (!seq) return t.bad;
  const number = formatReviewNumber(seq);
  const word = words[1]?.toLowerCase();
  const action = word ? ACTIONS[word as keyof typeof ACTIONS] : undefined;
  if (word && !action) return t.bad;

  const found = await deps.reviews.findProjects(owner.userId, seq);
  const projectId = found.includes(sites.active.id) ? sites.active.id : found.length === 1 ? found[0]! : null;
  if (!projectId) return fill(found.length ? t.which : t.notFound, { number });
  const siteName = cut(sites.all.find((s) => s.id === projectId)?.name || "—", 60);
  const got = await deps.reviews.get(owner.userId, projectId, seq);
  if (!got || got.status === "deleted") return fill(t.notFound, { number });
  if (!action) return [`<b>${number}</b> · ${t.status[got.status]} · ${siteName}`, reviewSummary(got, lang), "", fill(t.commands, { number })].join("\n");
  // Changing a review only on the chosen site: a number typed for one site never moves another's.
  if (projectId !== sites.active.id) return fill(t.otherSite, { number, site: siteName });
  if (!(await deps.limiter.hit(`reviews:o:${owner.userId}`, 300, 3_600_000)).allowed) return botText[lang].tooMany;
  if (action === "approve" && !(await deps.checkText([got.name ?? "", got.text ?? "", got.reply ?? ""], { userId: owner.userId, projectId })).ok) return fill(t.content, { number });
  const r = await deps.reviews.act(owner.userId, projectId, seq, action);
  // An approved review hidden: it leaves the live site now (the answer says so; a second message says how it went).
  if (r.ok && got.status === "approved" && action === "hide" && deps.takeOff) {
    const off = await deps.takeOff(owner.userId, projectId);
    if (off.done && deps.followUp) deps.followUp(off.done.then((res) => fill(t.takeOff[res], { number, site: siteName })));
    return fill(t.takeOffStart[off.state], { number, site: siteName, page: off.where?.page ?? "/", section: off.where?.section ?? "" });
  }
  if (r.ok) return fill(t.done[action], { number, site: siteName });
  if (r.error === "not_found") return fill(t.notFound, { number });
  return fill(t.wrongStatus, { number, site: siteName, status: r.status ? t.status[r.status] : "—" });
}
