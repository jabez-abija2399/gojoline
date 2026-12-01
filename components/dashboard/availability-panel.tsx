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
 * Sold out: one switch per priced item of the live site. A mark stays until the owner switches it
 * back. Each switch saves at once (optimistic); a failed save goes back and says so in its own row.
 */
export function AvailabilityPanel({ t, locale, projectId }: { t: Messages["dashboard"]["soldOut"]; locale: Locale; projectId: string }) {
  const [state, setState] = useState<{ live: boolean; items: Item[] } | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Said to screen readers; a failure is also shown in the row it belongs to.
  const [note, setNote] = useState("");
  const [rowError, setRowError] = useState<Record<string, string>>({});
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
  }, [projectId, attempt]);

  const flip = (key: string, soldOut: boolean) => setState((s) => (s ? { ...s, items: s.items.map((i) => (i.key === key ? { ...i, soldOut } : i)) } : s));

  async function toggle(item: Item) {
    if (saving.has(item.key)) return;
    const next = !item.soldOut;
    const name = say(item.name, locale);
    flip(item.key, next);
    setRowError((r) => {
      const next = { ...r };
      delete next[item.key];
      return next;
    });
    setSaving((s) => new Set(s).add(item.key));
    const res = await fetch(`/api/projects/${projectId}/availability`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: item.key, soldOut: next }) }).catch(() => null);
    setSaving((s) => {
      const n = new Set(s);
      n.delete(item.key);
      return n;
    });
    if (res?.ok) return setNote(format(next ? t.savedOut : t.savedBack, { item: name }));
    flip(item.key, !next);
    const code = ((await res?.json().catch(() => ({}))) as { error?: string } | undefined)?.error;
    const text = code === "full" ? t.full : code === "unknown_item" || code === "not_live" ? t.changed : t.failed;
    setRowError((r) => ({ ...r, [item.key]: text }));
    setNote(`${name}: ${text}`);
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
        <div role="alert" className="flex flex-col items-start gap-3">
          <p>{t.loadFailed}</p>
          <button
            type="button"
            onClick={() => {
              setError(false);
              setAttempt((a) => a + 1);
            }}
            className="min-h-11 rounded-lg border border-line px-4 text-sm font-medium"
          >
            {t.retry}
          </button>
        </div>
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
        <span className={`text-sm ${out ? "font-semibold text-ink" : "text-ink-muted"}`}>{out ? format(t.count, { n: String(out) }) : t.none}</span>
      </div>
      <p className="text-ink-muted">{t.intro}</p>
      {groups(state.items, locale).map((g, gi) => (
        <div key={gi} className="flex flex-col">
          {g.title && <h3 className="border-b border-line pb-2 text-sm font-semibold text-ink-muted">{g.title}</h3>}
          <ul className="flex flex-col divide-y divide-line">
            {g.items.map((item) => {
              const id = `so-${item.key}`;
              const name = say(item.name, locale);
              const failed = rowError[item.key];
              return (
                <li key={item.key} className="flex min-h-14 items-center gap-3 py-2">
                  <label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer flex-col">
                    <span className={`[overflow-wrap:anywhere] font-medium ${item.soldOut ? "text-ink-muted line-through" : ""}`}>{name}</span>
                    <span className="text-sm text-ink-muted tabular-nums">
                      {itemPrice(item.price, locale)} · <span className={item.soldOut ? "font-semibold text-ink" : ""}>{item.soldOut ? t.soldOut : t.available}</span>
                    </span>
                    {failed && <span className="text-sm font-medium text-destructive">{failed}</span>}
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
                  {/* Off: an outlined track with a dark knob; on: a filled ink track. Both 3:1 or more in light and dark. */}
                  <label htmlFor={id} aria-hidden="true" className="relative inline-flex h-11 w-16 shrink-0 cursor-pointer items-center justify-center rounded-full peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-link">
                    <span className={`relative h-7 w-12 rounded-full border-2 transition-colors ${item.soldOut ? "border-ink bg-ink" : "border-ink-muted bg-sunken"}`}>
                      <span className={`absolute top-0.5 size-5 rounded-full transition-[inset-inline-start] ${item.soldOut ? "start-5.5 bg-white" : "start-0.5 bg-ink-muted"}`} />
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <p role="status" aria-live="polite" className="sr-only">
        {note}
      </p>
    </section>
  );
}
