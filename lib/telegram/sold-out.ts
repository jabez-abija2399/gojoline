import { itemPrice } from "@/lib/availability/price";
import { ownerAvailability, setItemSoldOut, type AvailabilityDeps, type OwnerItem } from "@/lib/availability/service";
import type { RateLimiter } from "@/lib/rate-limit";
import { escapeHtml } from "./client";
import { botText, fill } from "./messages";

/** Telegram allows 4,096 characters a message: replies stop well before, with room for the last line. */
const MAX_REPLY = 3_800;
/** Item names are cut before escaping (escaping can make them up to 5× longer). */
const MAX_NAME = 60;
/** "back" (or the Amharic word for "available") puts items back on sale; numbers alone mark them sold out. */
const BACK = /^(back|on|አለ|ተመልሷል)$/i;

/**
 * "/soldout" lists the live site's priced items, numbered, with what is sold out. "/soldout 2 5"
 * marks items 2 and 5 sold out and "/soldout back 2" puts item 2 back on sale: the command says what
 * to set (never a flip), so an old number can't turn an item the wrong way, and the reply names
 * every item it changed. Available on every plan, like the dashboard switch.
 */
export async function soldOutCommand(
  deps: { availability: AvailabilityDeps; limiter: RateLimiter; changed?: (projectId: string) => void },
  owner: { userId: string; locale: "en" | "am" },
  project: { id: string; name: string },
  args: string,
): Promise<string> {
  const t = botText[owner.locale];
  const lang = owner.locale;
  const now = await ownerAvailability(deps.availability, owner.userId, project.id);
  if (!now.live) return t.soldOutNotLive;
  if (now.items.length === 0) return t.soldOutEmpty;
  const name = (i: OwnerItem) => escapeHtml(Array.from(i.name[lang] || i.name.en || i.name.am || "—").slice(0, MAX_NAME).join(""));
  const line = (i: OwnerItem, n: number) => `${n}. ${i.soldOut ? "❌" : "✅"} ${name(i)}, ${itemPrice(i.price, lang)}: ${i.soldOut ? t.soldOutMarked : t.soldOutAvailable}`;
  /** Lines under a heading until the reply is full; the rest is counted in a last line. */
  const reply = (head: string, lines: string[]) => {
    let out = head;
    for (let k = 0; k < lines.length; k++) {
      if (out.length + lines[k]!.length + 1 > MAX_REPLY) return `${out}\n${fill(t.soldOutMore, { n: String(lines.length - k) })}`;
      out += `\n${lines[k]}`;
    }
    return out;
  };

  const words = args.split(/[\s,]+/).filter(Boolean);
  const back = words.length > 0 && BACK.test(words[0]!);
  const numbers = back ? words.slice(1) : words;
  if (numbers.length === 0) return reply(`${fill(t.soldOutList, { site: escapeHtml(Array.from(project.name || "—").slice(0, MAX_NAME).join("")) })}\n`, now.items.map((i, k) => line(i, k + 1)));
  const picked: number[] = [];
  for (const raw of numbers.slice(0, 20)) {
    const n = /^\d{1,3}$/.test(raw) ? Number(raw) : 0;
    if (n < 1 || n > now.items.length) return fill(t.soldOutBad, { n: escapeHtml(raw.slice(0, 10)) });
    if (!picked.includes(n)) picked.push(n);
  }
  if (!(await deps.limiter.hit(`availability:o:${owner.userId}`, 600, 3_600_000)).allowed) return t.tooMany;
  const done: string[] = [];
  let problem: string | null = null;
  for (const n of picked) {
    const r = await setItemSoldOut(deps.availability, owner.userId, project.id, now.items[n - 1]!.key, !back);
    if (r.ok) done.push(line(r.item, n));
    else problem = r.error === "full" ? t.soldOutFull : t.failed;
    if (problem) break;
  }
  // Whatever was saved shows on the site, even when a later item failed.
  if (done.length) deps.changed?.(project.id);
  if (!done.length) return problem ?? t.failed;
  const saved = reply(t.soldOutSaved, done);
  return problem ? `${saved}\n\n${problem}` : saved;
}
