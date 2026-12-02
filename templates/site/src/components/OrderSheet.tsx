import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useSite } from "../lib/context";
import { formatPrice, uiText } from "../lib/i18n";
import { publishMeta } from "../lib/meta";
import { formatTotals, type OrderDetails, type OrderMethod } from "../lib/order";
import { orderApi, placeOrder, type LineProblem, type PlacedOrder } from "../lib/order-api";
import { orderLinks, orderMessage } from "../lib/order-message";
import { orderText } from "../lib/order-text";
import type { Lang } from "../lib/types";
import { Icon } from "./Icon";
import { ORDER_FORM_ID, Stepper, useOrderLines, type OrderStore } from "./Order";
import { UiIcon } from "./UiIcon";

/* The basket sheet: loaded only when a visitor first opens (or starts filling) the basket. */

const words = {
  en: {
    howToGet: "How do you want it?",
    yourOrder: "Your order",
    total: "Total",
    pickup: "Pick up",
    delivery: "Delivery",
    yourName: "Your name",
    yourPhone: "Your phone",
    deliverTo: "Deliver to",
    deliverHint: "Area, street, a landmark",
    orderNote: "Anything else?",
    optional: "optional",
    sendTelegram: "Send order on Telegram",
    sendWhatsapp: "Send order on WhatsApp",
    sendHint: "Opens the chat with your order written. Just press send.",
    orderOpened: "Your order is written in the chat. Press send there to place it.",
    copyOrder: "Copy order",
    copied: "Copied",
    clearOrder: "Clear order",
    orderEmpty: "Your order is empty. Add something from the list.",
    exampleOrder: "This is an example site. On your site, the order opens your Telegram or WhatsApp with everything written.",
    callToOrder: "Call the shop to order: {phone}",
    placeOrder: "Place order",
    placing: "Placing your order…",
    placeHint: "You get an order number and a page to follow your order.",
    placedTitle: "Order placed",
    placedBody: "Keep this number. Pay and follow your order on its page.",
    openTrack: "Open my order page",
    copyLink: "Copy my order link",
    linkCopied: "Link copied. Keep it to follow your order.",
    alsoSend: "Send it to the shop's chat too, so they see it at once:",
    fallback: "We couldn't save your order online just now. Send it in the chat instead: the shop gets it there.",
    errName: "Please write your name.",
    errPhone: "Please write a phone number, like 0911 22 33 44.",
    errAddress: "Please write where to deliver.",
    errNote: "Please write this another way.",
    fixLines: "Some items can't be ordered. Change them to continue.",
    unknown: "No longer available. Remove it to continue.",
    sold_out: "Sold out. Remove it to continue.",
    qty: "Too many: up to 99.",
    currency: "Order this one separately.",
  },
  am: {
    howToGet: "እንዴት ይድረስዎ?",
    yourOrder: "የእርስዎ ትዕዛዝ",
    total: "ጠቅላላ",
    pickup: "መጥቼ እወስዳለሁ",
    delivery: "ይድረስልኝ",
    yourName: "ስምዎ",
    yourPhone: "ስልክዎ",
    deliverTo: "የሚደርስበት ቦታ",
    deliverHint: "ሰፈር፣ መንገድ፣ የሚታወቅ ቦታ",
    orderNote: "ሌላ የሚሉት አለ?",
    optional: "ካልፈለጉ ይተዉት",
    sendTelegram: "ትዕዛዙን በቴሌግራም ይላኩ",
    sendWhatsapp: "ትዕዛዙን በዋትስአፕ ይላኩ",
    sendHint: "ትዕዛዝዎ ተጽፎ ቴሌግራም ወይም ዋትስአፕ ይከፈታል። መላክን ብቻ ይጫኑ።",
    orderOpened: "ትዕዛዝዎ በቴሌግራም ወይም በዋትስአፕ ተጽፏል። ለማዘዝ እዚያ መላክን ይጫኑ።",
    copyOrder: "ትዕዛዙን ይቅዱ",
    copied: "ተቀድቷል",
    clearOrder: "ትዕዛዙን ያጽዱ",
    orderEmpty: "ትዕዛዝዎ ባዶ ነው። ከዝርዝሩ ይምረጡ።",
    exampleOrder: "ይህ የምሳሌ ድረ-ገጽ ነው። በእርስዎ ድረ-ገጽ ላይ ትዕዛዙ ሁሉ ተጽፎ ቴሌግራምዎን ወይም ዋትስአፕዎን ይከፍታል።",
    callToOrder: "ለማዘዝ ወደ ሱቁ ይደውሉ፦ {phone}",
    placeOrder: "ትዕዛዙን ያስገቡ",
    placing: "ትዕዛዝዎ እየገባ ነው…",
    placeHint: "የትዕዛዝ ቁጥር እና ትዕዛዝዎን የሚከታተሉበት ገጽ ያገኛሉ።",
    placedTitle: "ትዕዛዙ ገብቷል",
    placedBody: "ይህን ቁጥር ይያዙ። በትዕዛዝ ገጹ ይክፈሉ እና ይከታተሉ።",
    openTrack: "የትዕዛዝ ገጼን ክፈት",
    copyLink: "የትዕዛዝ ሊንኬን ቅዳ",
    linkCopied: "ሊንኩ ተቀድቷል። ትዕዛዝዎን ለመከታተል ይያዙት።",
    alsoSend: "ወዲያው እንዲያዩት ወደ ሱቁ ቻትም ይላኩ፦",
    fallback: "ትዕዛዝዎን አሁን በመስመር ላይ ማስቀመጥ አልተቻለም። በምትኩ በቻት ይላኩ፤ ሱቁ እዚያ ይደርሰዋል።",
    errName: "እባክዎ ስምዎን ይጻፉ።",
    errPhone: "እባክዎ ስልክ ቁጥር ይጻፉ፤ ለምሳሌ 0911 22 33 44።",
    errAddress: "እባክዎ የሚደርስበትን ቦታ ይጻፉ።",
    errNote: "እባክዎ በሌላ መንገድ ይጻፉት።",
    fixLines: "አንዳንድ ዕቃዎች ማዘዝ አይቻልም። ለመቀጠል ይቀይሯቸው።",
    unknown: "ከእንግዲህ የለም። ለመቀጠል ያስወግዱት።",
    sold_out: "አልቋል። ለመቀጠል ያስወግዱት።",
    qty: "በጣም ብዙ ነው፤ እስከ 99።",
    currency: "ይህን ለብቻው ይዘዙ።",
  },
} as const;
const say = (key: keyof (typeof words)["en"], lang: Lang) => words[lang][key];

type Field = "name" | "phone" | "address" | "note";
const PHONE = /^[+\d][\d\s\-()]{5,20}$/;
/** A placed order: everything shown and sent comes from the server's answer, never the browser's basket. */
type Placed = PlacedOrder & { message: string; links: { telegram?: string; whatsapp?: string } };

/**
 * Change amounts, choose pickup or delivery, then place the order. With the order API (published
 * sites) it is saved first and gets a number and an order page, then can also go to the shop's
 * chat; without it, or when the API can't be reached, it goes to Telegram or WhatsApp as before.
 */
export default function OrderSheet({ store, open, onClose }: { store: OrderStore; open: boolean; onClose: () => void }) {
  const lines = useOrderLines(store);
  const { site, text, lang } = useSite();
  const ref = useRef<HTMLDialogElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const doneRef = useRef<HTMLParagraphElement>(null);
  const fallbackRef = useRef<HTMLParagraphElement>(null);
  const titleId = useId();
  const [details, setDetails] = useState<OrderDetails & { phone: string }>({ method: "pickup", name: "", phone: "", address: "", note: "" });
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [phase, setPhase] = useState<"edit" | "placing" | "fallback">("edit");
  const [placed, setPlaced] = useState<Placed | null>(null);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [problems, setProblems] = useState<Record<string, LineProblem>>({});
  const api = orderApi() !== null;
  const viaApi = api && phase !== "fallback";

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setSent(false);
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);

  // The placed order's panel takes focus once it is on screen.
  useEffect(() => {
    if (placed) doneRef.current?.focus();
  }, [placed]);

  // A changed basket is checked again on the next try.
  useEffect(() => setProblems({}), [lines]);

  const delivery = Boolean(site.ordering?.delivery);
  const method: OrderMethod = delivery ? details.method : "pickup";
  const set = (key: string, name: string, qty: number, row: number) => {
    // The row whose last one goes: focus moves to the row that takes its place, else the heading.
    if (qty <= 0)
      requestAnimationFrame(() => {
        const rows = listRef.current?.querySelectorAll<HTMLElement>(".order-stepper button:first-child");
        (rows?.[Math.min(row, (rows?.length ?? 1) - 1)] ?? headingRef.current)?.focus();
      });
    store.dispatch({ type: "set", key, qty }, qty <= 0 ? orderText("removedItem", lang).replace("{item}", () => name) : `${name}: ${Math.min(qty, 99)}`);
  };

  // The message and links are worked out only while the sheet is open.
  const message = open && !placed ? orderMessage(lines, { ...details, method }, text(site.name), lang) : (placed?.message ?? "");
  const links = placed?.links ?? (open ? orderLinks(site.business, message) : {});

  /** The chat-only order (no API, or the API down): also kept in the owner's dashboard, best effort. */
  function record(channel: "telegram" | "whatsapp") {
    setSent(true);
    if (placed || !publishMeta.dataApiUrl || !publishMeta.siteId || !publishMeta.siteKey) return;
    const answers = {
      items: lines.map((l) => `${l.qty} × ${l.name}`).join("\n").slice(0, 2000),
      total: formatTotals(lines, lang).slice(0, 300),
      method: `${method}, ${channel}`,
      name: details.name.trim().slice(0, 300),
      address: method === "delivery" ? details.address.trim().slice(0, 2000) : "",
      note: [details.phone.trim(), details.note.trim()].filter(Boolean).join(" · ").slice(0, 2000),
    };
    void fetch(`${publishMeta.dataApiUrl}/api/public/sites/${publishMeta.siteId}/forms/${ORDER_FORM_ID}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Site-Key": publishMeta.siteKey },
      // Each line's item key, in the same order as the lines: the Data API flags any sold out.
      body: JSON.stringify({ answers, keys: lines.map((l) => l.item ?? ""), lang, _hp: "", _ms: 60_000 }),
      keepalive: true,
    }).catch(() => undefined);
  }

  function check(): Partial<Record<Field, string>> {
    const out: Partial<Record<Field, string>> = {};
    if (!details.name.trim()) out.name = say("errName", lang);
    if (!PHONE.test(details.phone.trim())) out.phone = say("errPhone", lang);
    if (method === "delivery" && details.address.trim().length < 3) out.address = say("errAddress", lang);
    return out;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (phase === "placing") return;
    const found = check();
    setErrors(found);
    const first = (["address", "name", "phone"] as const).find((f) => found[f]);
    if (first) return document.getElementById(`${titleId}-${first}`)?.focus();
    setPhase("placing");
    const r = await placeOrder(lines, { ...details, method }, lang);
    if (r.ok) {
      // The message and the confirmation use the server's priced lines (a tampered basket changes nothing).
      const msg = orderMessage(r.lines, { ...details, method }, text(site.name), lang, r);
      setPlaced({ ...r, message: msg, links: orderLinks(site.business, msg) });
      setPhase("edit");
      store.dispatch({ type: "clear" }, `${say("placedTitle", lang)}: ${r.number}`);
      return;
    }
    if (r.kind === "lines") {
      setProblems(Object.fromEntries(r.problems.flatMap((p) => (lines[p.index] ? [[lines[p.index]!.key, p.reason]] : []))));
      setPhase("edit");
      return;
    }
    if (r.kind === "field") {
      const field = r.field as Field;
      setErrors({ [field]: say(field === "name" ? "errName" : field === "phone" ? "errPhone" : field === "address" ? "errAddress" : "errNote", lang) });
      setPhase("edit");
      return requestAnimationFrame(() => document.getElementById(`${titleId}-${field}`)?.focus());
    }
    // Couldn't reach the API: the chat still works, as before orders had numbers.
    setPhase("fallback");
    requestAnimationFrame(() => fallbackRef.current?.focus());
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the message is still in the chat links.
    }
  }

  const chatButtons = (primary: boolean) => (
    <>
      {links.telegram && (
        <a href={links.telegram} target="_blank" rel="noopener" className={`btn ${primary ? "btn-primary" : "btn-outline"}`} onClick={() => record("telegram")}>
          <UiIcon name="send" className="size-5" />
          {say("sendTelegram", lang)}
        </a>
      )}
      {links.whatsapp && (
        <a href={links.whatsapp} target="_blank" rel="noopener" className={`btn ${primary && !links.telegram ? "btn-primary" : "btn-outline"}`} onClick={() => record("whatsapp")}>
          <Icon name="message" className="size-5" />
          {say("sendWhatsapp", lang)}
        </a>
      )}
    </>
  );

  /** Once the chat has opened: copy the message, or (a chat-only order) start again. */
  const afterSent = sent && (
    <div className="flex flex-wrap justify-center gap-x-5 gap-y-1">
      <button type="button" className="arrow-link" onClick={copy}>
        {copied ? say("copied", lang) : say("copyOrder", lang)}
      </button>
      {!placed && (
        <button
          type="button"
          className="arrow-link"
          onClick={() => {
            store.dispatch({ type: "clear" }, orderText("orderEmptyShort", lang));
            onClose();
          }}
        >
          {say("clearOrder", lang)}
        </button>
      )}
    </div>
  );

  const close = () => {
    onClose();
    // A placed order's panel goes once the sheet is closed; the basket is empty for the next one,
    // and the pill that opened the sheet has gone, so focus goes to the page's heading.
    if (placed) {
      setPlaced(null);
      requestAnimationFrame(() => {
        // A heading takes focus only when it can (tabindex -1: focusable from code, not by Tab).
        const heading = document.querySelector<HTMLElement>("main h1") ?? document.getElementById("main");
        if (heading && !heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
        heading?.focus();
      });
    }
    setLinkCopied(false);
  };

  return (
    <dialog ref={ref} className="order-sheet" aria-labelledby={titleId} onClose={close} onClick={(e) => e.target === e.currentTarget && close()}>
      {open && (
        <div className="order-sheet-body">
          <div className="flex items-center justify-between gap-3">
            <h2 ref={headingRef} id={titleId} tabIndex={-1} className="font-heading text-2xl font-bold focus:outline-none">
              {say("yourOrder", lang)}
            </h2>
            <button type="button" className="order-icon-button" onClick={close} aria-label={uiText("close", lang)}>
              <UiIcon name="x" className="size-5" />
            </button>
          </div>

          {placed ? (
            <div className="grid gap-3">
              <div className="order-done">
                <p ref={doneRef} tabIndex={-1} className="font-semibold focus:outline-none">
                  {say("placedTitle", lang)}
                </p>
                <p className="order-number">{placed.number}</p>
                {placed.lines.length > 0 && (
                  <>
                    <ul className="order-lines">
                      {placed.lines.map((l) => (
                        <li key={l.key}>
                          <span className="tabular-nums text-muted">{l.qty} ×</span>
                          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{l.name}</span>
                          <span className="shrink-0 font-semibold tabular-nums">{formatPrice({ ...l.price, amountMinor: l.price.amountMinor * l.qty }, lang)}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="order-total">
                      <span>{say("total", lang)}</span>
                      <span className="tabular-nums">{formatTotals(placed.lines, lang)}</span>
                    </p>
                  </>
                )}
                <p className="text-muted">{say("placedBody", lang)}</p>
                <a href={placed.trackUrl} className="btn btn-primary">
                  {say("openTrack", lang)}
                </a>
                <button
                  type="button"
                  className="arrow-link justify-self-center"
                  onClick={() =>
                    void navigator.clipboard?.writeText(placed.trackUrl).then(
                      () => setLinkCopied(true),
                      () => undefined,
                    )
                  }
                >
                  {say("copyLink", lang)}
                </button>
                <p role="status" className="text-sm text-muted">
                  {linkCopied ? say("linkCopied", lang) : ""}
                </p>
              </div>
              {(links.telegram || links.whatsapp) && <p className="text-muted">{say("alsoSend", lang)}</p>}
              {chatButtons(false)}
              {afterSent}
            </div>
          ) : lines.length === 0 ? (
            <p className="text-muted">{say("orderEmpty", lang)}</p>
          ) : (
            <form className="grid gap-5" noValidate onSubmit={(e) => void submit(e)}>
              <ul ref={listRef} className="order-lines">
                {lines.map((l, i) => (
                  <li key={l.key} className="flex-wrap">
                    {/* Long names keep whole words: the stepper and price move to a second row first. */}
                    <span className="min-w-[8rem] flex-1 basis-[8rem] [overflow-wrap:break-word]">{l.name}</span>
                    <Stepper name={l.name} qty={l.qty} lang={lang} onLess={() => set(l.key, l.name, l.qty - 1, i)} onMore={() => set(l.key, l.name, l.qty + 1, i)} />
                    <span className="w-24 shrink-0 text-end font-semibold tabular-nums">{formatPrice({ ...l.price, amountMinor: l.price.amountMinor * l.qty }, lang)}</span>
                    {problems[l.key] && <span className="order-error w-full">{say(problems[l.key]!, lang)}</span>}
                  </li>
                ))}
              </ul>
              <p className="order-total">
                <span>{say("total", lang)}</span>
                <span className="tabular-nums">{formatTotals(lines, lang)}</span>
              </p>

              {delivery && (
                <fieldset className="order-choice min-w-0">
                  <legend className="sr-only">{say("howToGet", lang)}</legend>
                  {(["pickup", "delivery"] as const).map((m) => (
                    <label key={m}>
                      <input type="radio" name="order-method" checked={details.method === m} onChange={() => setDetails((d) => ({ ...d, method: m }))} />
                      <span>{say(m, lang)}</span>
                    </label>
                  ))}
                </fieldset>
              )}

              <div className="grid gap-3">
                {method === "delivery" && (
                  <Field id={`${titleId}-address`} label={say("deliverTo", lang)} error={errors.address} optional={api ? undefined : say("optional", lang)}>
                    {(p) => <textarea {...p} rows={2} maxLength={300} placeholder={say("deliverHint", lang)} value={details.address} onChange={(e) => setDetails((d) => ({ ...d, address: e.target.value }))} />}
                  </Field>
                )}
                <Field id={`${titleId}-name`} label={say("yourName", lang)} error={errors.name} optional={api ? undefined : say("optional", lang)}>
                  {(p) => <input {...p} autoComplete="name" maxLength={80} value={details.name} onChange={(e) => setDetails((d) => ({ ...d, name: e.target.value }))} />}
                </Field>
                {/* The form stays as it was when the API couldn't be reached: only the way to send changes. */}
                {api && (
                  <Field id={`${titleId}-phone`} label={say("yourPhone", lang)} error={errors.phone}>
                    {(p) => <input {...p} type="tel" autoComplete="tel" inputMode="tel" maxLength={22} value={details.phone} onChange={(e) => setDetails((d) => ({ ...d, phone: e.target.value }))} />}
                  </Field>
                )}
                <Field id={`${titleId}-note`} label={say("orderNote", lang)} error={errors.note} optional={say("optional", lang)}>
                  {(p) => <input {...p} maxLength={200} value={details.note} onChange={(e) => setDetails((d) => ({ ...d, note: e.target.value }))} />}
                </Field>
              </div>

              <div className="grid gap-2">
                {Object.keys(problems).length > 0 && (
                  <p role="alert" className="order-error text-center">
                    {say("fixLines", lang)}
                  </p>
                )}
                {phase === "fallback" && (
                  <p ref={fallbackRef} tabIndex={-1} role="alert" className="text-center font-semibold focus:outline-none">
                    {say("fallback", lang)}
                  </p>
                )}
                {viaApi ? (
                  <>
                    <button type="submit" className="btn btn-primary" aria-disabled={phase === "placing" || undefined}>
                      {phase === "placing" ? say("placing", lang) : say("placeOrder", lang)}
                    </button>
                    <p role="status" className="text-center text-sm text-muted">
                      {phase === "placing" ? say("placing", lang) : say("placeHint", lang)}
                    </p>
                  </>
                ) : (
                  <>
                    {chatButtons(true)}
                    {!links.telegram && !links.whatsapp &&
                      (site.business.phone ? (
                        <a className="btn btn-outline" href={`tel:${site.business.phone.replace(/[^\d+]/g, "")}`}>
                          {say("callToOrder", lang).replace("{phone}", () => site.business.phone ?? "")}
                        </a>
                      ) : (
                        !api && <p className="text-center text-muted">{say("exampleOrder", lang)}</p>
                      ))}
                    <p role="status" className="text-center text-sm text-muted">
                      {sent ? say("orderOpened", lang) : say("sendHint", lang)}
                    </p>
                    {afterSent}
                  </>
                )}
              </div>
            </form>
          )}
        </div>
      )}
    </dialog>
  );
}

function Field({ id, label, optional, error, children }: { id: string; label: string; optional?: string; error?: string; children: (props: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode }) {
  return (
    <div className="order-field">
      <label htmlFor={id}>
        {label}
        {optional && <span className="text-muted"> ({optional})</span>}
      </label>
      {children({ id, ...(error ? { "aria-invalid": true as const, "aria-describedby": `${id}-error` } : {}) })}
      {error && (
        <span id={`${id}-error`} className="order-error">
          {error}
        </span>
      )}
    </div>
  );
}
