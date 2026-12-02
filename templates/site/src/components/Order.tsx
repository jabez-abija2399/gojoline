import { createContext, lazy, Suspense, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType, type ReactNode } from "react";
import { onSoldOut, soldOutNow, useSoldOut } from "../lib/availability";
import { BASE } from "../lib/base";
import { useSite } from "../lib/context";
import { formatTotals, itemCount, lineKey, orderingOn, orderReducer, parseSavedOrder, TRACK_PATH, type OrderAction, type OrderLine } from "../lib/order";
import { orderText } from "../lib/order-text";
import { startOrderFetch } from "../lib/order-early";
import { paintedHeading } from "../lib/painted";
import type { Lang, Price, Text } from "../lib/types";
import { hasStickyActions } from "../sections/StickyActions";
import { UiIcon } from "./UiIcon";

/*
 * Ordering, the part every page of an ordering site loads: the basket store, the Add buttons,
 * the pill and the status line. The sheet loads when the visitor first opens the basket.
 * Sites that don't take orders get an empty stand-in for this file (scripts/only-used-styles.ts).
 */

/** The form the dashboard lists orders under (registered at publish when ordering is on). */
export const ORDER_FORM_ID = "web-order";

// Each lazy part and the order API code it uses are fetched together, not one after the other.
const loadSheet = () => Promise.all([import("./OrderSheet"), import("../lib/order-api")]).then(([m]) => m);
const OrderSheet = lazy(loadSheet);
const loadTrack = () => Promise.all([import("./OrderTrack"), import("../lib/order-api")]).then(([m]) => m.default);

// On the order page, its status request starts as this file loads, before the page hydrates (on a
// slow phone hydrating alone takes a second), alongside the page's own chunk.
if (typeof location !== "undefined" && location.pathname.replace(/\/+$/, "").endsWith(TRACK_PATH)) startOrderFetch(location.hash);

/**
 * The order tracking page ("/track-order"): a prerendered shell (heading, a box that keeps its
 * room) and, once the page is in the browser, the status from the Data API in its own small chunk.
 * The page's early script writes the status into the shell as soon as it has it, before this
 * script runs (lib/status-paint.ts): the shell keeps what it wrote (the heading starts from it,
 * lib/painted.ts; the box's content is left alone) until the chunk has arrived and draws the same in its place.
 */
export function OrderTrackPage() {
  const { page, text } = useSite();
  const [Track, setTrack] = useState<ComponentType<{ onHeading: (text: string | null) => void }> | null>(null);
  // One heading for the page's whole life (screen readers keep their place): the page's title, then
  // what the early script or the live part says (the order's number).
  // What the early script already wrote stays (lib/painted.ts).
  const [heading, setHeading] = useState<string | null>(() => paintedHeading("order-track"));
  useEffect(() => {
    // Already started when this file loaded (below); a no-op then.
    startOrderFetch(location.hash);
    void loadTrack().then((c) => setTrack(() => c), () => undefined);
  }, []);
  return (
    <section className="order-track">
      <h1 className="font-heading text-3xl font-bold tabular-nums" suppressHydrationWarning>
        {heading ?? text(page.title)}
      </h1>
      {Track ? <Track onHeading={setHeading} /> : <div aria-hidden="true" className="order-track-skeleton" data-early="" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: "" }} />}
    </section>
  );
}

export interface OrderStore {
  get: () => OrderLine[];
  /** What the status line says after the last change. */
  said: () => string;
  subscribe: (fn: () => void) => () => void;
  dispatch: (action: OrderAction, say?: string) => void;
}

/** A small store outside React: each Add button listens to its own line only. */
function createStore(): OrderStore {
  let lines: OrderLine[] = [];
  let said = "";
  const subs = new Set<() => void>();
  return {
    get: () => lines,
    said: () => said,
    subscribe: (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    dispatch: (action, say) => {
      const next = orderReducer(lines, action);
      if (next === lines && say === undefined) return;
      lines = next;
      if (say !== undefined) said = say;
      subs.forEach((f) => f());
    },
  };
}

interface OrderContextValue {
  store: OrderStore;
  open: () => void;
}

const OrderContext = createContext<OrderContextValue | null>(null);

/** One basket per site: per origin, and per demo path when Gojoline shows templates side by side. */
const storageKey = () => `gojo-order:${BASE}`;
const noLines: OrderLine[] = [];
const noSubscribe = () => () => undefined;

export function useOrderLines(store: OrderStore): OrderLine[] {
  return useSyncExternalStore(store.subscribe, store.get, () => noLines);
}

/** Basket for the whole site: kept while the visitor moves between pages (this tab only). */
export function OrderProvider({ children }: { children: ReactNode }) {
  const { site, lang } = useSite();
  const on = orderingOn(site);
  const [store] = useState(createStore);
  const [sheet, setSheet] = useState<"never" | "open" | "closed">("never");
  // A short visible note when sold-out items leave the basket (screen readers hear the status line).
  const [notice, setNotice] = useState("");
  const value = useMemo<OrderContextValue>(() => ({ store, open: () => setSheet("open") }), [store]);

  // The saved basket is read after the first render, so the prerendered page and first paint match.
  useEffect(() => {
    if (!on) return;
    try {
      store.dispatch({ type: "load", lines: parseSavedOrder(sessionStorage.getItem(storageKey())) });
    } catch {
      // Storage off: start empty.
    }
    // Items the owner has marked sold out leave the basket (now, and whenever the live answer arrives).
    const dropSoldOut = () => {
      const gone = store.get().filter((l) => l.item && soldOutNow().has(l.item));
      if (!gone.length) return;
      const said = gone.map((l) => orderText("soldOutRemoved", lang).replace("{item}", () => l.name)).join(". ");
      store.dispatch({ type: "drop", items: soldOutNow() }, said);
      setNotice(said);
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => setNotice(""), 6000);
    };
    let noticeTimer: ReturnType<typeof setTimeout> | undefined;
    dropSoldOut();
    const offSoldOut = onSoldOut(dropSoldOut);
    let had = store.get().length > 0;
    document.documentElement.toggleAttribute("data-basket", had);
    const offLines = store.subscribe(() => {
      const lines = store.get();
      try {
        sessionStorage.setItem(storageKey(), JSON.stringify(lines));
      } catch {
        // Private mode or storage off: the basket still works on this page.
      }
      // Room at the bottom of the page for the pill (order.css): only when it appears or goes.
      const has = lines.length > 0;
      if (has !== had) document.documentElement.toggleAttribute("data-basket", (had = has));
      // The sheet's code is fetched while the visitor is still choosing.
      if (has) void loadSheet();
    });
    return () => {
      offSoldOut();
      offLines();
      clearTimeout(noticeTimer);
    };
  }, [on, store, lang]);

  if (!on) return <>{children}</>;
  return (
    <OrderContext.Provider value={value}>
      {children}
      <OrderBar />
      {notice && (
        <p aria-hidden="true" className={`order-notice ${hasStickyActions(site) ? "above-actions" : ""}`}>
          {notice}
        </p>
      )}
      <Announcer />
      {sheet !== "never" && (
        <Suspense fallback={null}>
          <OrderSheet store={store} open={sheet === "open"} onClose={() => setSheet("closed")} />
        </Suspense>
      )}
    </OrderContext.Provider>
  );
}

/** What changed, then the basket: "Macchiato added. 3 items, 190 Birr". Always present, so it is read. */
function Announcer() {
  const { store } = useContext(OrderContext)!;
  const { lang } = useSite();
  const said = useSyncExternalStore(store.subscribe, store.said, () => "");
  const lines = useOrderLines(store);
  return (
    <p role="status" className="sr-only">
      {said ? `${said}. ${summary(lines, lang)}` : ""}
    </p>
  );
}

export function summary(lines: OrderLine[], lang: Lang): string {
  const n = itemCount(lines);
  return n === 0 ? orderText("orderEmptyShort", lang) : `${n === 1 ? orderText("oneItem", lang) : orderText("itemsInOrder", lang).replace("{n}", String(n))}, ${formatTotals(lines, lang)}`;
}

/**
 * "Add" beside a priced item, then − 2 + once it is in the basket. The slot keeps one size either
 * way (no shift when a saved basket comes back), and focus stays on the item.
 * Lines are keyed by where the item sits (page, section, position) and its price: each language's
 * pages carry only their own words, so a name can't be the key if a basket is to survive a switch.
 */
export function AddToOrder({ name, price, item, at, className = "" }: { name: Text; price: Price; /** The item's stable key (lib/items.ts) */ item?: string; /** "<section>.<category>.<item>" on this page */ at: string; className?: string }) {
  const ctx = useContext(OrderContext);
  const { text, lang, page } = useSite();
  const slot = useRef<HTMLSpanElement>(null);
  const key = lineKey(`${page.path}#${at}`, price);
  const qty = useSyncExternalStore(ctx?.store.subscribe ?? noSubscribe, () => ctx?.store.get().find((l) => l.key === key)?.qty ?? 0, () => 0);
  const soldOut = useSoldOut(item);
  if (!ctx) return null;
  const store = ctx.store;
  const label = text(name);
  // Sold out: the Add button stays where it was, turned off (its line already left the basket).
  // The price's "Sold out" label says it to screen readers; the dimmed button is left out for them.
  if (soldOut)
    return (
      <span className={`order-slot ${className}`}>
        <button type="button" className="order-add" disabled aria-hidden="true" tabIndex={-1}>
          <UiIcon name="plus" className="size-4" />
          <span aria-hidden="true">{orderText("add", lang)}</span>
        </button>
      </span>
    );
  const set = (n: number) => store.dispatch({ type: "set", key, qty: n }, n <= 0 ? orderText("removedItem", lang).replace("{item}", () => label) : `${label}: ${Math.min(n, 99)}`);
  // Once the slot has re-rendered: the new + after Add, Add again after the last one goes.
  const focusAfter = (selector: string) => requestAnimationFrame(() => slot.current?.querySelector<HTMLElement>(selector)?.focus());
  return (
    <span ref={slot} className={`order-slot ${className}`}>
      {qty > 0 ? (
        <Stepper
          name={label}
          qty={qty}
          lang={lang}
          onLess={() => {
            if (qty === 1) focusAfter(".order-add");
            set(qty - 1);
          }}
          onMore={() => set(qty + 1)}
        />
      ) : (
        <button
          type="button"
          className="order-add"
          onClick={() => {
            store.dispatch({ type: "add", line: { key, ...(item ? { item } : {}), name: label, price } }, orderText("addedItem", lang).replace("{item}", () => label));
            focusAfter("[data-more]");
          }}
          aria-label={orderText("addItem", lang).replace("{add}", () => orderText("add", lang)).replace("{item}", () => label)}
        >
          <UiIcon name="plus" className="size-4" />
          <span aria-hidden="true">{orderText("add", lang)}</span>
        </button>
      )}
    </span>
  );
}

export function Stepper({ name, qty, lang, onLess, onMore }: { name: string; qty: number; lang: Lang; onLess: () => void; onMore: () => void }) {
  return (
    <span role="group" aria-label={name} className="order-stepper">
      <button type="button" onClick={onLess} aria-label={orderText("less", lang).replace("{item}", () => name)}>
        <UiIcon name="minus" className="size-4" />
      </button>
      <span className="tabular-nums">{qty}</span>
      <button type="button" data-more onClick={onMore} aria-label={orderText("more", lang).replace("{item}", () => name)}>
        <UiIcon name="plus" className="size-4" />
      </button>
    </span>
  );
}

/** A pill at the bottom once something is in the basket: count, total, and the way to finish. */
function OrderBar() {
  const { store, open } = useContext(OrderContext)!;
  const { site, lang } = useSite();
  const lines = useOrderLines(store);
  const n = itemCount(lines);
  if (n === 0) return null;
  return (
    <div className={`order-bar ${hasStickyActions(site) ? "above-actions" : ""}`}>
      <button type="button" className="order-bar-button" onClick={open}>
        <span className="order-bar-count" aria-hidden="true">
          {n}
        </span>
        <span className="flex-1 text-start">{orderText("viewOrder", lang)}</span>
        <span className="sr-only">, {n === 1 ? orderText("oneItem", lang) : orderText("itemsInOrder", lang).replace("{n}", String(n))}, </span>
        <span className="tabular-nums">{formatTotals(lines, lang)}</span>
      </button>
    </div>
  );
}
