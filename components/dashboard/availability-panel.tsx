"use client";

import { useEffect, useState } from "react";
import type { Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { format } from "@/lib/i18n/format";
import { itemPrice } from "@/lib/availability/price";

type Text = Partial<Record<Locale, string>>;
interface Item {
  key: string;
  name: Text;
  price: { amountMinor: number; currency: string };
  section: Text;
  category?: Text;
  soldOut: boolean;
}

const card = "flex flex-col gap-4 rounded-2xl border border-line bg-white p-4 sm:p-6";
const say = (t: Text | undefined, lang: Locale) => t?.[lang] || t?.en || t?.am || "";

/** Groups in page order: a menu's categories, then each card section. */
function groups(items: Item[], lang: Locale): { title: string; items: Item[] }[] {
  const out: { title: string; items: Item[] }[] = [];
  for (const item of items) {
    const title = say(item.category ?? item.section, lang);
    const last = out.at(-1);
    if (last?.title === title) last.items.push(item);
    else out.push({ title, items: [item] });
  }
  return out;
}

/**
 * Sold out today: one switch per priced item of the live site. Each switch saves at once
 * (optimistic) and goes back with a message if the save fails.
 */
export function AvailabilityPanel({ t, locale, projectId }: { t: Messages["dashboard"]["soldOut"]; locale: Locale; projectId: string }) {
  const [state, setState] = useState<{ live: boolean; items: Item[] } | null>(null);
  const [error, setError] = useState(false);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const [saving, setSaving] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/projects/${projectId}/availability`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("load"))))
      .then((d: { live: boolean; items: Item[] }) => !cancelled && setState(d))
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const flip = (key: string, soldOut: boolean) => setState((s) => (s ? { ...s, items: s.items.map((i) => (i.key === key ? { ...i, soldOut } : i)) } : s));

  async function toggle(item: Item) {
    if (saving.has(item.key)) return;
    const next = !item.soldOut;
    const name = say(item.name, locale);
    flip(item.key, next);
    setSaving((s) => new Set(s).add(item.key));
    const res = await fetch(`/api/projects/${projectId}/availability`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: item.key, soldOut: next }) }).catch(() => null);
    setSaving((s) => {
      const n = new Set(s);
      n.delete(item.key);
      return n;
    });
    if (res?.ok) return setNote({ text: format(next ? t.savedOut : t.savedBack, { item: name }), bad: false });
    flip(item.key, !next);
    const code = ((await res?.json().catch(() => ({}))) as { error?: string } | undefined)?.error;
    setNote({ text: code === "full" ? t.full : code === "unknown_item" || code === "not_live" ? t.changed : t.failed, bad: true });
  }

  const heading = (
    <h2 id="dash-soldout-title" className="text-base font-semibold">
      {t.title}
    </h2>
  );
  if (error)
    return (
      <section aria-labelledby="dash-soldout-title" className={card}>
        {heading}
        <p role="alert">{t.failed}</p>
      </section>
    );
  if (!state)
    return (
      <section aria-labelledby="dash-soldout-title" className={card} aria-busy="true">
        {heading}
        <div aria-hidden="true" className="h-24 animate-pulse rounded-xl bg-line" />
      </section>
    );
  if (!state.live || state.items.length === 0)
    return (
      <section aria-labelledby="dash-soldout-title" className={card}>
        {heading}
        <p className="text-ink-muted">{state.live ? t.empty : t.notLive}</p>
      </section>
    );

  const out = state.items.filter((i) => i.soldOut).length;
  return (
    <section aria-labelledby="dash-soldout-title" className={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        {heading}
        <span className={`text-sm font-semibold ${out ? "text-destructive" : "text-ink-muted"}`}>{out ? format(t.count, { n: String(out) }) : t.none}</span>
      </div>
      <p className="text-ink-muted">{t.intro}</p>
      {groups(state.items, locale).map((g, gi) => (
        <div key={gi} className="flex flex-col">
          {g.title && <h3 className="border-b border-line pb-2 text-sm font-semibold text-ink-muted">{g.title}</h3>}
          <ul className="flex flex-col divide-y divide-line">
            {g.items.map((item) => {
              const id = `so-${item.key}`;
              const name = say(item.name, locale);
              return (
                <li key={item.key} className="flex min-h-14 items-center gap-3 py-2">
                  <label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer flex-col">
                    <span className={`[overflow-wrap:anywhere] font-medium ${item.soldOut ? "text-ink-muted line-through" : ""}`}>{name}</span>
                    <span className="text-sm text-ink-muted tabular-nums">
                      {itemPrice(item.price, locale)} · <span className={item.soldOut ? "font-semibold text-destructive" : ""}>{item.soldOut ? t.soldOut : t.available}</span>
                    </span>
                  </label>
                  <input
                    id={id}
                    type="checkbox"
                    role="switch"
                    checked={item.soldOut}
                    aria-label={format(t.switchLabel, { item: name })}
                    onChange={() => void toggle(item)}
                    className="peer sr-only"
                  />
                  <label htmlFor={id} aria-hidden="true" className="relative inline-flex h-11 w-16 shrink-0 cursor-pointer items-center justify-center rounded-full peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink">
                    <span className={`relative h-7 w-12 rounded-full transition-colors ${item.soldOut ? "bg-destructive" : "bg-line"}`}>
                      <span className={`absolute top-1 size-5 rounded-full bg-white shadow transition-[inset-inline-start] ${item.soldOut ? "start-6" : "start-1"}`} />
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <p role="status" aria-live="polite" className={`min-h-6 text-sm ${note?.bad ? "text-destructive" : "text-ink-muted"}`}>
        {note?.text ?? ""}
      </p>
    </section>
  );
}
