import type { BookingServiceInput } from "./settings";

type Text = { en?: string; am?: string };
const text = (v: unknown): Text | null => {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const out: Text = {};
  if (typeof o.en === "string" && o.en.trim()) out.en = o.en.trim().slice(0, 60);
  if (typeof o.am === "string" && o.am.trim()) out.am = o.am.trim().slice(0, 60);
  return out.en || out.am ? out : null;
};
const price = (v: unknown) => {
  const p = v as { amountMinor?: unknown; currency?: unknown } | undefined;
  return p && Number.isSafeInteger(p.amountMinor) && (p.amountMinor as number) >= 0 && (p.currency === "ETB" || p.currency === "USD") ? { amountMinor: p.amountMinor as number, currency: p.currency as "ETB" | "USD" } : null;
};
/** Placeholders still to be filled ("[service name]") are no service. */
const real = (t: Text) => !Object.values(t).some((s) => /^\[.*\]$/.test(s ?? ""));

/**
 * Services the owner can start their booking setup from, read from the published site: the booking
 * section's own list (with durations), else the `services` items, else priced cards and menu items
 * (30 minutes each, to change). Never throws; at most 20.
 */
export function suggestServices(siteJson: string | null): BookingServiceInput[] {
  let site: { pages?: { sections?: Record<string, unknown>[] }[] };
  try {
    site = JSON.parse(siteJson ?? "") as typeof site;
  } catch {
    return [];
  }
  const sections = (Array.isArray(site.pages) ? site.pages : []).flatMap((p) => (Array.isArray(p?.sections) ? p.sections : []));
  const out: BookingServiceInput[] = [];
  const add = (name: Text | null, durationMin: number, p: ReturnType<typeof price>, id?: unknown) => {
    if (!name || !real(name) || out.length >= 20) return;
    const d = Number.isInteger(durationMin) && durationMin >= 5 && durationMin <= 480 && durationMin % 5 === 0 ? durationMin : 30;
    out.push({ name, durationMin: d, price: p, ...(typeof id === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) ? { id } : {}) });
  };
  const booking = sections.find((s) => s?.type === "booking" && Array.isArray(s.services) && s.services.length);
  if (booking) {
    for (const s of booking.services as Record<string, unknown>[]) add(text(s.name), Number(s.duration), price(s.price), s.id);
    return out;
  }
  for (const s of sections.filter((x) => x?.type === "services")) for (const it of (s.items as Record<string, unknown>[]) ?? []) add(text(it.title), 30, price(it.price));
  if (out.length) return out;
  for (const s of sections.filter((x) => x?.type === "cards" && x.layout !== "pricing")) for (const it of (s.items as Record<string, unknown>[]) ?? []) if (it.price) add(text(it.title), 30, price(it.price), it.id);
  return out;
}
