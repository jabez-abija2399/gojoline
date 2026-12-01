import { itemPrice } from "@/lib/availability/price";
import { ownerAvailability, setItemSoldOut, type AvailabilityDeps } from "@/lib/availability/service";
import type { RateLimiter } from "@/lib/rate-limit";
import { escapeHtml } from "./client";
import { botText, fill } from "./messages";

/** A Telegram message holds 4096 characters: the list stops well before. */
const MAX_LISTED = 60;

/**
 * "/soldout" lists the live site's priced items, numbered, with what is sold out; "/soldout 2 5"
 * switches those items (sold out ↔ available). Numbers follow the list's order, which is the
 * site's own (the same as the dashboard). Available on every plan, like the dashboard switch.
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
  const name = (i: (typeof now.items)[number]) => escapeHtml(i.name[lang] || i.name.en || i.name.am || "—");
  const line = (i: (typeof now.items)[number], n: number) => `${n}. ${i.soldOut ? "❌" : "✅"} ${name(i)}, ${itemPrice(i.price, lang)}: ${i.soldOut ? t.soldOutMarked : t.soldOutAvailable}`;

  const numbers = args.split(/[\s,]+/).filter(Boolean);
  if (numbers.length === 0) {
    const list = now.items.slice(0, MAX_LISTED).map((i, k) => line(i, k + 1));
    const more = now.items.length > MAX_LISTED ? `\n${fill(t.soldOutMore, { n: String(now.items.length - MAX_LISTED) })}` : "";
    return `${fill(t.soldOutList, { site: escapeHtml(project.name || "—") })}\n\n${list.join("\n")}${more}`;
  }
  const picked: number[] = [];
  for (const raw of numbers.slice(0, 20)) {
    const n = /^\d{1,3}$/.test(raw) ? Number(raw) : 0;
    if (n < 1 || n > Math.min(now.items.length, MAX_LISTED)) return fill(t.soldOutBad, { n: escapeHtml(raw.slice(0, 10)) });
    if (!picked.includes(n)) picked.push(n);
  }
  if (!(await deps.limiter.hit(`availability:o:${owner.userId}`, 600, 3_600_000)).allowed) return t.tooMany;
  const done: string[] = [];
  for (const n of picked) {
    const item = now.items[n - 1]!;
    const r = await setItemSoldOut(deps.availability, owner.userId, project.id, item.key, !item.soldOut);
    if (!r.ok) return r.error === "full" ? t.soldOutFull : t.failed;
    done.push(line(r.item, n));
  }
  deps.changed?.(project.id);
  return `${t.soldOutSaved}\n${done.join("\n")}`;
}
