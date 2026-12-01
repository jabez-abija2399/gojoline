"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ChartColumn, CircleHelp, Clock, Images, LayoutPanelTop, ListOrdered, Loader2, MapPin, Megaphone, MessageSquareQuote, Newspaper, Phone, Tags, Users, Wallet, X, type LucideIcon } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { format } from "@/lib/i18n/format";
// Types only: the catalogue itself comes from the server, so no template code is in this download.
import type { BlockCatalogue } from "@/lib/template/blocks";

type T = Messages["builder"];
type Category = BlockCatalogue["blocks"][number]["category"];
type Words = { en?: string; am?: string };
export type BlockAdded = { name: string; page: string; after: string; ask: string };

const CATEGORIES: Category[] = ["info", "trust", "showcase", "sell", "contact"];
const ICONS: Record<string, LucideIcon> = {
  faq: CircleHelp,
  steps: ListOrdered,
  schedule: Clock,
  posts: Newspaper,
  testimonials: MessageSquareQuote,
  stats: ChartColumn,
  gallery: Images,
  team: Users,
  pricing: Tags,
  pay: Wallet,
  contact: Phone,
  map: MapPin,
  cta: Megaphone,
};

/** The owner's language first, then whichever the site has. */
function pick(w: Words | undefined, locale: Locale): string {
  return (w?.[locale] ?? w?.en ?? w?.am ?? "").trim();
}

/**
 * "Add a section": ready-made blocks by category, each with an icon and one line on what it is
 * for. The owner picks the page and where (the best place by default); one tap adds it with
 * [placeholder] words, free and as a new version, so Undo takes it away. The chat then says what to
 * tell the AI to fill it.
 */
export function BlocksDialog({ t, locale, projectId, open, onClose, onAdded }: { t: T; locale: Locale; projectId: string; open: boolean; onClose: () => void; onAdded: (data: { versions: unknown; version: { number: number } }, info: BlockAdded) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const uid = useId();
  const [catalogue, setCatalogue] = useState<BlockCatalogue | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [page, setPage] = useState("/");
  const [where, setWhere] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ block: string; text: string } | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

  const load = useCallback(() => {
    setLoadFailed(false);
    setCatalogue(null);
    fetch(`/api/projects/${projectId}/blocks`)
      .then((r) => (r.ok ? (r.json() as Promise<BlockCatalogue>) : Promise.reject(new Error(String(r.status)))))
      .then((data) => {
        setCatalogue(data);
        setPage((p) => (data.pages.some((x) => x.path === p) ? p : (data.pages[0]?.path ?? "/")));
      })
      .catch(() => setLoadFailed(true));
  }, [projectId]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setError(null);
      d.showModal();
      load();
    }
    if (!open && d.open) d.close();
  }, [open, load]);

  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: "nearest" });
  }, [error]);

  const close = () => {
    if (!busy) onClose();
  };

  const pageLabel = (p: BlockCatalogue["pages"][number]) => pick(p.nav, locale) || (p.path === "/" ? t.blocksHome : pick(p.title, locale) || p.path);
  const current = catalogue?.pages.find((p) => p.path === page);

  async function add(block: BlockCatalogue["blocks"][number]) {
    if (busy || !current) return;
    setBusy(block.id);
    setError(null);
    const position = where === "" ? undefined : Number(where);
    const res = await fetch(`/api/projects/${projectId}/blocks`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ block: block.id, page, position }) }).catch(() => null);
    setBusy(null);
    if (!res?.ok) {
      const code = res ? ((await res.json().catch(() => null)) as { error?: string } | null)?.error : undefined;
      const text = res?.status === 409 ? t.lookBusy : res?.status === 429 ? t.blocksRate : res?.status === 503 ? t.lookPaused : code === "full" ? t.blocksFull : t.blocksFailed;
      setError({ block: block.id, text });
      return;
    }
    const data = (await res.json()) as { versions: unknown; version: { number: number }; position: number };
    // The same page name as in the picker, and the section it now follows.
    const before = current.sections[data.position - 1];
    onAdded(data, {
      name: pick(block.name, locale),
      page: format(t.blocksAddedPage, { page: pageLabel(current) }),
      after: before ? format(t.blocksAddedAfter, { section: pick(before.label, locale) }) : "",
      ask: t.blocksAsk[block.id] ?? "",
    });
    // Closed here and now: focus goes back to the button that opened it, then the parent moves it on (the close event tells the parent).
    ref.current?.close();
  }

  const select = "min-h-11 w-full rounded-lg border border-line bg-white px-3 text-base text-ink disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-9 lg:text-sm";

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${uid}-title`}
      aria-describedby={`${uid}-intro`}
      // The dialog can close itself (a second Escape): the parent always hears about it.
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => e.target === ref.current && close()}
      className="m-auto max-h-[92dvh] w-[min(96vw,44rem)] overflow-y-auto rounded-2xl border border-line bg-white p-0 text-ink shadow-2xl backdrop:bg-scrim open:animate-[pop-in_0.2s_ease-out]"
    >
      <div className="flex flex-col gap-4 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 id={`${uid}-title`} className="text-lg font-semibold">
            {t.blocksTitle}
          </h2>
          <button type="button" onClick={close} aria-disabled={busy ? true : undefined} aria-label={t.close} className="flex size-11 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-sunken hover:text-ink aria-disabled:opacity-50 lg:size-9">
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
        <p id={`${uid}-intro`} className="-mt-2 text-base text-ink-muted">
          {t.blocksIntro}
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
            {t.blocksPage}
            <select
              className={select}
              value={page}
              disabled={!catalogue}
              onChange={(e) => {
                setPage(e.target.value);
                setWhere("");
              }}
            >
              {(catalogue?.pages ?? [{ path: "/", title: {}, sections: [] }]).map((p) => (
                <option key={p.path} value={p.path}>
                  {catalogue ? pageLabel(p) : t.blocksHome}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
            {t.blocksWhere}
            <select className={select} value={where} disabled={!catalogue} onChange={(e) => setWhere(e.target.value)}>
              <option value="">{t.blocksSuggested}</option>
              {current?.sections.map((s, i) => (
                <option key={i} value={i + 1}>
                  {format(t.blocksAfter, { name: pick(s.label, locale) })}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Always present (hidden when quiet), so "Adding the section..." is read out. */}
        <p role="status" className={busy ? "text-sm text-ink-muted" : "sr-only"}>
          {busy ? t.blocksAdding : ""}
        </p>

        {loadFailed ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-paper p-4 text-sm">
            <span className="text-danger">{t.blocksLoadFailed}</span>
            <button type="button" onClick={load} className="min-h-11 rounded-full border border-line bg-white px-4 font-medium hover:bg-sunken lg:min-h-9">
              {t.retry}
            </button>
          </div>
        ) : !catalogue ? (
          // Skeleton while the list loads.
          <ul aria-hidden="true" className="grid gap-3 sm:grid-cols-2">
            {Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="h-[4.5rem] animate-pulse rounded-xl bg-sunken" />
            ))}
          </ul>
        ) : (
          <div className="flex flex-col gap-5" aria-busy={Boolean(busy)}>
            {CATEGORIES.map((cat) => {
              const blocks = catalogue.blocks.filter((b) => b.category === cat);
              if (blocks.length === 0) return null;
              return (
                <section key={cat} aria-labelledby={`${uid}-${cat}`} className="flex flex-col gap-2">
                  <h3 id={`${uid}-${cat}`} className="text-sm font-semibold text-ink-muted">
                    {t.blocksCategories[cat]}
                  </h3>
                  <ul className="grid gap-2.5 sm:grid-cols-2">
                    {blocks.map((block) => {
                      const Icon = ICONS[block.id] ?? LayoutPanelTop;
                      // Still allowed (a second FAQ, more cards), but the owner sees it is there.
                      const already = current?.sections.some((x) => x.type === block.type);
                      return (
                        <li key={block.id} className="flex flex-col gap-1.5">
                          <button
                            type="button"
                            onClick={() => void add(block)}
                            // Not `disabled`: the pressed button keeps keyboard focus while the section is added.
                            aria-disabled={busy ? true : undefined}
                            className={`flex min-h-11 w-full items-start gap-3 rounded-xl border border-line p-3 text-start transition-colors hover:border-faint hover:bg-sunken aria-disabled:cursor-default ${busy && busy !== block.id ? "opacity-50" : ""}`}
                          >
                            <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-sunken text-ink">
                              {busy === block.id ? <Loader2 className="size-5 animate-spin" /> : <Icon className="size-5" />}
                            </span>
                            <span className="flex min-w-0 flex-col gap-0.5">
                              <span className="text-base font-medium leading-snug">
                                {pick(block.name, locale)}
                              </span>
                              <span className="text-base text-ink-muted">
                                {pick(block.purpose, locale)}
                              </span>
                              {already && <span className="mt-1 w-fit rounded-full bg-sunken px-2 py-0.5 text-sm font-semibold text-ink">{t.blocksAlready}</span>}
                            </span>
                          </button>
                          {error?.block === block.id && (
                            <p ref={errorRef} role="alert" className="px-1 text-sm text-danger">
                              {error.text}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </dialog>
  );
}
