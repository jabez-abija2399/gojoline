import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { useSite } from "../lib/context";
import { formatPrice, localePath } from "../lib/i18n";
import { claimOrder, fetchOrder, orderFromLocation, TX_REF, type TrackedOrder } from "../lib/order-api";
import type { Lang, Text } from "../lib/types";

/* The order tracking page's live part: loaded in its own chunk on that page only. */

const words = {
  en: {
    order: "Order {number}",
    steps: ["Order placed", "Payment sent", "Payment confirmed", "Ready", "Delivered"],
    stepsNoPay: ["Order placed", "Confirmed", "Ready", "Delivered"],
    progress: "Progress",
    pay: "Pay {total} to the account below. Check that the name is {holder}. Then send the transaction ID from your SMS. The shop checks its own account and confirms here; until then your order is not confirmed.",
    payMany: "Pay {total} to one of the accounts below. Check the name on the account. Then send the transaction ID from your SMS. The shop checks its own account and confirms here; until then your order is not confirmed.",
    wait: "The shop will contact you to confirm your order.",
    wait_confirm: "Thank you! The shop is checking your payment ({ref}). This page shows it when they confirm.",
    preparing: "Payment confirmed. Your order is being prepared.",
    preparingNoPay: "Your order is confirmed and being prepared.",
    readyPickup: "Your order is ready. You can pick it up now.",
    readyDelivery: "Your order is ready and on its way soon.",
    done: "Delivered. Thank you for your order!",
    cancelled: "This order was cancelled. Contact the shop if you have a question.",
    payTo: "Pay to",
    holder: "Name on account: {name}",
    copy: "Copy",
    copied: "Copied",
    claimTitle: "Send the transaction ID",
    claimAgain: "Wrong ID? Send it again",
    paidBy: "How did you pay?",
    choose: "Choose how you paid.",
    ref: "Transaction ID",
    refHint: "As it is in your SMS, like FT24123ABC12",
    refBad: "Please write the transaction ID as it is in your SMS (letters and numbers).",
    send: "Send",
    sending: "Sending…",
    claimLate: "The shop has already moved your order on. Refresh to see it.",
    tooMany: "You've sent the ID several times. The shop will contact you.",
    items: "Your items",
    total: "Total",
    refresh: "Refresh",
    checked: "Updated {time}: {status}",
    loading: "Loading your order…",
    none: "Open the link you got when you ordered to see your order here.",
    notFound: "We couldn't find this order. Check that you opened the whole link from your order.",
    down: "Couldn't load your order. Check your connection and try again.",
    failed: "Couldn't send that. Check your connection and try again.",
    home: "Back to the home page",
    call: "Call the shop",
    kinds: { telebirr: "Telebirr", cbe: "Commercial Bank of Ethiopia", awash: "Awash Bank", dashen: "Dashen Bank", abyssinia: "Bank of Abyssinia", other: "Bank" },
    short: { telebirr: "Telebirr", cbe: "CBE", other: "Other bank" },
  },
  am: {
    order: "ትዕዛዝ {number}",
    steps: ["ትዕዛዝ ገብቷል", "ክፍያ ተልኳል", "ክፍያ ተረጋግጧል", "ዝግጁ", "ደርሷል"],
    stepsNoPay: ["ትዕዛዝ ገብቷል", "ተረጋግጧል", "ዝግጁ", "ደርሷል"],
    progress: "ሂደት",
    pay: "{total} ከታች ወዳለው ሂሳብ ይክፈሉ። የሂሳቡ ስም {holder} መሆኑን ያረጋግጡ። ከዚያ በኤስኤምኤስ የመጣውን የግብይት ቁጥር (Transaction ID) ይላኩ። ሱቁ ገንዘቡ መግባቱን አይቶ እዚህ ያረጋግጣል።",
    payMany: "{total} ከታች ካሉት ሂሳቦች ወደ አንዱ ይክፈሉ። የሂሳቡን ስም ያረጋግጡ። ከዚያ በኤስኤምኤስ የመጣውን የግብይት ቁጥር (Transaction ID) ይላኩ። ሱቁ ገንዘቡ መግባቱን አይቶ እዚህ ያረጋግጣል።",
    wait: "ሱቁ ትዕዛዝዎን ለማረጋገጥ ያገኝዎታል።",
    wait_confirm: "እናመሰግናለን! ሱቁ ክፍያዎን ({ref}) እያጣራ ነው። ሲያረጋግጡ ይህ ገጽ ያሳያል።",
    preparing: "ክፍያው ተረጋግጧል። ትዕዛዝዎ እየተዘጋጀ ነው።",
    preparingNoPay: "ትዕዛዝዎ ተረጋግጧል፤ እየተዘጋጀ ነው።",
    readyPickup: "ትዕዛዝዎ ዝግጁ ነው። አሁን መጥተው መውሰድ ይችላሉ።",
    readyDelivery: "ትዕዛዝዎ ዝግጁ ነው፤ በቅርቡ ይደርስዎታል።",
    done: "ደርሷል። ስላዘዙ እናመሰግናለን!",
    cancelled: "ይህ ትዕዛዝ ተሰርዟል። ጥያቄ ካለዎት ሱቁን ያግኙ።",
    payTo: "የሚከፈልበት",
    holder: "የሂሳቡ ስም፦ {name}",
    copy: "ቅዳ",
    copied: "ተቀድቷል",
    claimTitle: "የግብይት ቁጥሩን ይላኩ",
    claimAgain: "ቁጥሩ ተሳስቷል? እንደገና ይላኩ",
    paidBy: "በምን ከፈሉ?",
    choose: "በምን እንደከፈሉ ይምረጡ።",
    ref: "የግብይት ቁጥር (Transaction ID)",
    refHint: "በኤስኤምኤስዎ እንዳለው፤ ለምሳሌ FT24123ABC12",
    refBad: "እባክዎ የግብይት ቁጥሩን በኤስኤምኤስዎ እንዳለው ይጻፉ (ፊደላትና ቁጥሮች)።",
    send: "ላክ",
    sending: "በመላክ ላይ…",
    claimLate: "ሱቁ ትዕዛዝዎን አስቀድሞ አሳልፏል። ለማየት ያድሱት።",
    tooMany: "ቁጥሩን ብዙ ጊዜ ልከዋል። ሱቁ ያገኝዎታል።",
    items: "ዕቃዎችዎ",
    total: "ጠቅላላ",
    refresh: "አድስ",
    checked: "{time} ላይ ታድሷል፦ {status}",
    loading: "ትዕዛዝዎ እየተጫነ ነው…",
    none: "ትዕዛዝዎን እዚህ ለማየት ሲያዝዙ ያገኙትን ሊንክ ይክፈቱ።",
    notFound: "ይህን ትዕዛዝ ማግኘት አልተቻለም። ከትዕዛዝዎ ያገኙትን ሙሉ ሊንክ መክፈትዎን ያረጋግጡ።",
    down: "ትዕዛዝዎን መጫን አልተቻለም። ግንኙነትዎን አረጋግጠው እንደገና ይሞክሩ።",
    failed: "መላክ አልተቻለም። ግንኙነትዎን አረጋግጠው እንደገና ይሞክሩ።",
    home: "ወደ መነሻ ገጽ ይመለሱ",
    call: "ወደ ሱቁ ይደውሉ",
    kinds: { telebirr: "ቴሌብር", cbe: "የኢትዮጵያ ንግድ ባንክ", awash: "አዋሽ ባንክ", dashen: "ዳሽን ባንክ", abyssinia: "አቢሲኒያ ባንክ", other: "ባንክ" },
    short: { telebirr: "ቴሌብር", cbe: "ንግድ ባንክ", other: "ሌላ ባንክ" },
  },
} as const;

/** How far along each status is on the steps (cancelled shows its own note). Without pay-by-transfer there is no payment step. */
const STEP: Record<TrackedOrder["status"], number> = { placed: 0, payment_claimed: 1, confirmed: 2, paid: 2, ready: 3, delivered: 4, cancelled: -1 };
const STEP_NO_PAY: Record<TrackedOrder["status"], number> = { placed: 0, payment_claimed: 0, confirmed: 1, paid: 1, ready: 2, delivered: 3, cancelled: -1 };

/** What the page says comes next (also read out after a refresh). */
export function nextText(o: TrackedOrder, lang: Lang): string {
  const w = words[lang];
  const say = (t: Text | undefined) => t?.[lang] || t?.en || t?.am || "";
  const total = formatPrice({ amountMinor: o.totalMinor, currency: o.currency as "ETB" }, lang);
  if (o.next === "pay") return o.pay.length === 1 ? w.pay.replace("{total}", total).replace("{holder}", say(o.pay[0]!.holder)) : w.payMany.replace("{total}", total);
  if (o.next === "wait_confirm") return w.wait_confirm.replace("{ref}", o.txRef ?? "");
  if (o.next === "ready") return o.method === "delivery" ? w.readyDelivery : w.readyPickup;
  if (o.next === "preparing" && !o.txRef) return w.preparingNoPay;
  return w[o.next];
}

export default function OrderTrack() {
  const { site, lang, page, text } = useSite();
  const w = words[lang];
  const [which, setWhich] = useState(() => orderFromLocation(window.location));
  const [state, setState] = useState<{ order?: TrackedOrder; error?: "not_found" | "down"; at?: Date; loading: boolean }>({ loading: Boolean(which) });
  const nextRef = useRef<HTMLParagraphElement>(null);

  // Another order's link opened in the same tab.
  useEffect(() => {
    const onHash = () => setWhich(orderFromLocation(window.location));
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  const load = useCallback(async () => {
    if (!which) return;
    setState((s) => ({ ...s, loading: true }));
    const r = await fetchOrder(which.number, which.token);
    setState((s) => (r.ok ? { order: r.order, at: new Date(), loading: false } : { order: s.order, error: r.kind === "not_found" ? "not_found" : "down", at: s.at, loading: false }));
  }, [which]);

  useEffect(() => {
    void load();
  }, [load]);

  const time = (d: Date) => new Intl.DateTimeFormat(lang === "am" ? "am-ET" : "en-GB", { timeStyle: "short" }).format(d);
  const o = state.order;
  const phone = site.business.phone;
  const ways = (
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      <a className="arrow-link" href={localePath("/", lang, site)}>
        {w.home}
      </a>
      {phone && (
        <a className="arrow-link" href={`tel:${phone.replace(/[^\d+]/g, "")}`}>
          {w.call}: {phone}
        </a>
      )}
    </div>
  );

  if (!which)
    return (
      <>
        <h1 className="font-heading text-3xl font-bold">{text(page.title)}</h1>
        <p>{w.none}</p>
        {ways}
      </>
    );

  return (
    <>
      <h1 className="font-heading text-3xl font-bold tabular-nums">{w.order.replace("{number}", which.number)}</h1>
      {!o && state.loading && (
        <div role="status" className="order-track-skeleton">
          <span className="sr-only">{w.loading}</span>
        </div>
      )}
      {state.error && (
        <div role="alert" className="order-next">
          <p>{state.error === "not_found" ? w.notFound : w.down}</p>
          {state.error === "not_found" && ways}
        </div>
      )}
      {o && <Status order={o} lang={lang} token={which.token} nextRef={nextRef} onChange={(order) => setState({ order, at: new Date(), loading: false })} />}
      {(o || state.error === "down") && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" className="btn btn-outline" onClick={() => void load()} aria-disabled={state.loading || undefined}>
            {w.refresh}
          </button>
          {/* Read out after each refresh: the time and what comes next now. */}
          <p role="status" className="text-sm text-muted">
            {state.loading ? w.loading : state.at && o ? w.checked.replace("{time}", time(state.at)).replace("{status}", nextText(o, lang)) : ""}
          </p>
        </div>
      )}
    </>
  );
}

export function Status({ order: o, lang, token, nextRef, onChange }: { order: TrackedOrder; lang: Lang; token: string; nextRef?: RefObject<HTMLParagraphElement | null>; onChange: (o: TrackedOrder) => void }) {
  const w = words[lang];
  const total = formatPrice({ amountMinor: o.totalMinor, currency: o.currency as "ETB" }, lang);
  // Shops paid on delivery or in person have no payment step.
  const noPay = o.pay.length === 0 && !o.txRef;
  const step = (noPay ? STEP_NO_PAY : STEP)[o.status];
  const steps = noPay ? w.stepsNoPay : w.steps;
  const say = (t: Text | undefined) => t?.[lang] || t?.en || t?.am || "";
  return (
    <>
      {o.status === "cancelled" ? null : (
        <ol className="order-steps" aria-label={w.progress}>
          {steps.map((label, i) => (
            <li key={i} {...(i < step || (i === step && i === steps.length - 1) ? { "data-done": "" } : {})} aria-current={i === step ? "step" : undefined}>
              {label}
            </li>
          ))}
        </ol>
      )}
      <div className="order-next">
        <p ref={nextRef} tabIndex={-1} className="order-next-text font-semibold focus:outline-none">
          {nextText(o, lang)}
        </p>
        {o.pay.length > 0 && (o.next === "pay" || o.next === "wait_confirm") && (
          <>
            {o.next === "pay" && (
              <ul className="order-accounts" aria-label={w.payTo}>
                {o.pay.map((a, i) => (
                  <Account key={i} label={say(a.name) || w.kinds[a.kind as keyof typeof w.kinds] || w.kinds.other} account={a.account} holder={say(a.holder)} lang={lang} />
                ))}
              </ul>
            )}
            <Claim lang={lang} order={o} token={token} again={o.next === "wait_confirm"} onChange={(order) => {
              onChange(order);
              // Focus moves to what the page now says (the form has gone or folded).
              requestAnimationFrame(() => nextRef?.current?.focus());
            }} />
          </>
        )}
      </div>
      <section aria-labelledby="order-items" className="grid gap-2">
        <h2 id="order-items" className="font-heading text-xl font-bold">{w.items}</h2>
        <ul className="order-lines">
          {o.lines.map((l, i) => (
            <li key={i}>
              <span className="tabular-nums text-muted">{l.qty} ×</span>
              <span className="min-w-0 flex-1 [overflow-wrap:break-word]">{say(l.name)}</span>
              <span className="shrink-0 font-semibold tabular-nums">{formatPrice({ amountMinor: l.unitMinor * l.qty, currency: o.currency as "ETB" }, lang)}</span>
            </li>
          ))}
        </ul>
        <p className="order-total">
          <span>{w.total}</span>
          <span className="tabular-nums">{total}</span>
        </p>
      </section>
    </>
  );
}

function Account({ label, account, holder, lang }: { label: string; account: string; holder: string; lang: Lang }) {
  const w = words[lang];
  const [copied, setCopied] = useState(false);
  return (
    <li>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-muted">{label}</span>
        <span className="block font-semibold tabular-nums [overflow-wrap:anywhere]">{account}</span>
        <span className="block text-sm">{w.holder.replace("{name}", holder)}</span>
      </span>
      <button
        type="button"
        className="btn btn-outline"
        aria-label={`${w.copy} ${account}`}
        onClick={() =>
          void navigator.clipboard?.writeText(account.replace(/\s+/g, "")).then(
            () => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            },
            () => undefined,
          )
        }
      >
        {copied ? w.copied : w.copy}
      </button>
    </li>
  );
}

type Method = "telebirr" | "cbe" | "other";

/** The ways to say how you paid: the shop's own accounts (other banks are "other", named as the shop names them). */
function payChoices(o: TrackedOrder, lang: Lang): { method: Method; label: string }[] {
  const w = words[lang];
  const out: { method: Method; label: string }[] = [];
  for (const a of o.pay) {
    const method: Method = a.kind === "telebirr" || a.kind === "cbe" ? a.kind : "other";
    if (!out.some((c) => c.method === method)) out.push({ method, label: method === "other" ? (a.name?.[lang] || a.name?.en || w.kinds[a.kind as keyof typeof w.kinds] || w.short.other) : w.short[method] });
  }
  return out;
}

function Claim({ lang, order, token, again, onChange }: { lang: Lang; order: TrackedOrder; token: string; again: boolean; onChange: (o: TrackedOrder) => void }) {
  const w = words[lang];
  const id = useId();
  const choices = payChoices(order, lang);
  // Chosen for the customer only when the shop has one way to be paid.
  const [method, setMethod] = useState<Method | null>(choices.length === 1 ? choices[0]!.method : null);
  const [ref, setRef] = useState("");
  const [error, setError] = useState<{ field: "method" | "ref"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!method) {
      setError({ field: "method", text: w.choose });
      return document.querySelector<HTMLInputElement>(`input[name="${id}-method"]`)?.focus();
    }
    const clean = ref.replace(/\s+/g, "");
    if (!TX_REF.test(clean)) {
      setError({ field: "ref", text: w.refBad });
      return document.getElementById(`${id}-ref`)?.focus();
    }
    setError(null);
    setBusy(true);
    const r = await claimOrder(order.number, token, clean, method);
    setBusy(false);
    if (r.ok) {
      setRef("");
      setNote("");
      return onChange(r.order);
    }
    if (r.kind === "invalid") return setError({ field: "ref", text: w.refBad });
    setNote(r.kind === "late" ? w.claimLate : r.kind === "down" ? w.failed : w.tooMany);
  }

  const form = (
    <form className="grid gap-3" noValidate onSubmit={(e) => void submit(e)}>
      {choices.length > 1 && (
        <fieldset className="order-choice order-choice-quiet" style={{ gridTemplateColumns: `repeat(${choices.length}, 1fr)` }} aria-describedby={error?.field === "method" ? `${id}-err` : undefined}>
          <legend className="sr-only">{w.paidBy}</legend>
          {choices.map((c) => (
            <label key={c.method}>
              <input type="radio" name={`${id}-method`} checked={method === c.method} onChange={() => setMethod(c.method)} />
              <span>{c.label}</span>
            </label>
          ))}
        </fieldset>
      )}
      <div className="order-field">
        <label htmlFor={`${id}-ref`}>{w.ref}</label>
        <input id={`${id}-ref`} value={ref} onChange={(e) => setRef(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} placeholder={w.refHint} aria-describedby={error ? `${id}-err` : undefined} aria-invalid={error?.field === "ref" ? true : undefined} />
      </div>
      {error && (
        <span id={`${id}-err`} className="order-error">
          {error.text}
        </span>
      )}
      <button type="submit" className="btn btn-primary" aria-disabled={busy || undefined}>
        {busy ? w.sending : w.send}
      </button>
      <p role="status" className="text-sm">
        {note}
      </p>
    </form>
  );

  return again ? (
    <details>
      <summary className="arrow-link cursor-pointer">{w.claimAgain}</summary>
      <div className="pt-3">{form}</div>
    </details>
  ) : (
    <div className="grid gap-2">
      <h2 className="font-heading text-xl font-bold">{w.claimTitle}</h2>
      {form}
    </div>
  );
}
