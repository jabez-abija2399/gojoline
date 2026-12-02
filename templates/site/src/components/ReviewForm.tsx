import { useEffect, useRef, useState, type FormEvent } from "react";
import { useSite } from "../lib/context";
import { sendReview, type ReviewResult } from "../lib/review-api";
import { MAX_REVIEW_NAME, MAX_REVIEW_TEXT } from "../lib/reviews";
import type { Lang } from "../lib/types";

/*
 * The review form (its own chunk, loaded on "Write a review"): name (or only initials), an optional
 * rating, the review, and an optional phone or email that only the business sees. Nothing shows on
 * the site until the owner approves it and publishes.
 */

const WORDS = {
  en: {
    title: "Write a review",
    name: "Your name",
    initials: "Show only my initials",
    rating: "Your rating (optional)",
    noRating: "No rating",
    star: "{n} star",
    stars: "{n} stars",
    text: "Your review",
    left: "{n} characters left",
    contact: "Phone or email (optional)",
    contactHint: "Only {business} sees it, if they want to answer you.",
    send: "Send review",
    sending: "Sending…",
    cancel: "Cancel",
    required: "Please fill this in.",
    contactBad: "Enter a phone number or an email address, or leave it empty.",
    sent: "Thank you! Your review was sent to {business}. If they approve it, it will appear on this page.",
    preview: "Reviews can be sent once the site is published.",
    already: "You've already sent a review today. Thank you!",
    full: "{business} has many reviews waiting to be read. Please try again in a few days.",
    numbers: "Please leave out phone numbers and long numbers. To be contacted, use the private field below.",
    tooMany: "Too many reviews from here right now. Please try again later.",
    content: "Your review can't be sent as written. Please change it and try again.",
    links: "Please leave out links and web addresses.",
    down: "Couldn't send your review. Check your connection and try again.",
  },
  am: {
    title: "ግምገማ ይጻፉ",
    name: "ስምዎ",
    initials: "የስሜን የመጀመሪያ ፊደላት ብቻ አሳይ",
    rating: "ደረጃዎ (ካሻዎት)",
    noRating: "ደረጃ የለም",
    star: "{n} ኮከብ",
    stars: "{n} ኮከቦች",
    text: "ግምገማዎ",
    left: "{n} ፊደላት ቀርተዋል",
    contact: "ስልክ ወይም ኢሜይል (ካሻዎት)",
    contactHint: "{business} ብቻ ያየዋል፤ ሊመልስልዎ ከፈለገ።",
    send: "ግምገማውን ይላኩ",
    sending: "በመላክ ላይ…",
    cancel: "ይቅር",
    required: "እባክዎ ይህን ይሙሉ።",
    contactBad: "ስልክ ቁጥር ወይም ኢሜይል ያስገቡ፤ ወይም ባዶ ይተዉት።",
    sent: "እናመሰግናለን! ግምገማዎ ለ{business} ተልኳል። ካጸደቁት በዚህ ገጽ ላይ ይታያል።",
    preview: "ድረ-ገጹ ከታተመ በኋላ ግምገማ መላክ ይቻላል።",
    already: "ዛሬ ግምገማ ልከዋል። እናመሰግናለን!",
    full: "{business} የሚያነባቸው ብዙ ግምገማዎች እየጠበቁ ናቸው። እባክዎ ከጥቂት ቀናት በኋላ እንደገና ይሞክሩ።",
    numbers: "እባክዎ ስልክ ቁጥሮችንና ረጅም ቁጥሮችን አያስገቡ። እንዲያገኙዎ ከፈለጉ ከታች ያለውን የግል ቦታ ይጠቀሙ።",
    tooMany: "ከዚህ ብዙ ግምገማዎች ተልከዋል። እባክዎ ቆየት ብለው እንደገና ይሞክሩ።",
    content: "ግምገማዎ እንደተጻፈው መላክ አይችልም። እባክዎ ቀይረው እንደገና ይሞክሩ።",
    links: "እባክዎ ሊንኮችንና የድረ-ገጽ አድራሻዎችን አያስገቡ።",
    down: "ግምገማዎን መላክ አልተቻለም። ግንኙነትዎን አረጋግጠው እንደገና ይሞክሩ።",
  },
} satisfies Record<Lang, Record<string, string>>;

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));
const PHONE = /^[+\d][\d\s\-()]{5,20}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const input = "min-h-11 w-full rounded-site border border-line bg-white px-3 py-2 text-base aria-[invalid=true]:border-2 aria-[invalid=true]:border-current";

type Field = "name" | "text" | "contact";
const FAILED: Record<Exclude<ReviewResult, { ok: true }>["kind"], keyof (typeof WORDS)["en"]> = { preview: "preview", already: "already", full: "full", too_many: "tooMany", content: "content", links: "links", numbers: "numbers", invalid: "down", down: "down" };
/** A field's or the form's problem: words first, never colour alone (as the order and booking forms). */
const errorStyle = "text-sm font-semibold before:content-['⚠_']";

export default function ReviewForm({ business, onClose, onReady }: { business: string; onClose: () => void; onReady?: () => void }) {
  const { lang } = useSite();
  const w = WORDS[lang];
  const [startedAt] = useState(() => Date.now());
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [problem, setProblem] = useState<string | null>(null);
  const [rating, setRating] = useState(0);
  const [length, setLength] = useState(0);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const doneRef = useRef<HTMLParagraphElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // Focus moves into the form, then the section's button (which held it while this loaded) goes.
  useEffect(() => {
    titleRef.current?.focus();
    onReady?.();
  }, []);
  useEffect(() => {
    if (status === "sent") doneRef.current?.focus();
  }, [status]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "sending") return;
    const data = new FormData(e.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    const text = String(data.get("text") ?? "").trim();
    const contact = String(data.get("contact") ?? "").trim();
    const found: Partial<Record<Field, string>> = {};
    if (!name) found.name = w.required;
    if (!text) found.text = w.required;
    if (contact && !PHONE.test(contact) && !EMAIL.test(contact)) found.contact = w.contactBad;
    setErrors(found);
    setProblem(null);
    const first = (["name", "text", "contact"] as const).find((f) => found[f]);
    if (first) return formRef.current?.querySelector<HTMLElement>(`#review-${first}`)?.focus();
    setStatus("sending");
    const r = await sendReview({ name, initialsOnly: data.get("initials") === "on", ...(rating ? { rating } : {}), text, ...(contact ? { contact } : {}), lang, _hp: String(data.get("_hp") ?? ""), _ms: Date.now() - startedAt });
    if (r.ok) return setStatus("sent");
    setStatus("idle");
    if (r.kind === "invalid" && (r.field === "name" || r.field === "text" || r.field === "contact")) {
      setErrors({ [r.field]: r.field === "contact" ? w.contactBad : w.required });
      return formRef.current?.querySelector<HTMLElement>(`#review-${r.field}`)?.focus();
    }
    setProblem(fill(w[FAILED[r.kind]], { business }));
  }

  if (status === "sent") {
    return (
      <p ref={doneRef} role="status" tabIndex={-1} className="w-full max-w-xl rounded-site border border-line bg-primary-soft p-6 font-semibold">
        {fill(w.sent, { business })}
      </p>
    );
  }
  const describe = (f: Field, hint?: string) => [errors[f] ? `review-${f}-error` : "", hint ?? ""].filter(Boolean).join(" ") || undefined;
  const error = (f: Field) => errors[f] && <p id={`review-${f}-error`} className={errorStyle}>{errors[f]}</p>;
  return (
    <form ref={formRef} onSubmit={submit} noValidate aria-labelledby="review-title" className="relative flex w-full max-w-xl flex-col gap-4 rounded-site border border-line bg-surface p-4 sm:p-6">
      <h3 id="review-title" ref={titleRef} tabIndex={-1} className="font-heading text-xl font-semibold focus:outline-none">{w.title}</h3>
      <div className="flex flex-col gap-1">
        <label htmlFor="review-name" className="font-medium">{w.name}</label>
        <input id="review-name" name="name" autoComplete="name" maxLength={MAX_REVIEW_NAME} aria-required="true" aria-invalid={errors.name ? true : undefined} aria-describedby={describe("name")} className={input} />
        {error("name")}
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" name="initials" className="size-6 shrink-0" />
          {w.initials}
        </label>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="font-medium">{w.rating}</legend>
        <div className="flex flex-wrap gap-2">
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <label key={n} className={`inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-site border px-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 ${rating === n ? "border-2 border-current font-semibold" : "border-line"}`}>
              <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} className="sr-only" />
              {n === 0 ? w.noRating : <><span aria-hidden="true">{n} ★</span><span className="sr-only">{fill(n === 1 ? w.star : w.stars, { n })}</span></>}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-col gap-1">
        <label htmlFor="review-text" className="font-medium">{w.text}</label>
        <textarea id="review-text" name="text" rows={5} maxLength={MAX_REVIEW_TEXT} aria-required="true" aria-invalid={errors.text ? true : undefined} aria-describedby={describe("text", "review-left")} onChange={(e) => setLength(e.currentTarget.value.length)} className={input} />
        {error("text")}
        <p id="review-left" className="text-sm text-muted">{fill(w.left, { n: MAX_REVIEW_TEXT - length })}</p>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="review-contact" className="font-medium">{w.contact}</label>
        <input id="review-contact" name="contact" autoComplete="tel" maxLength={120} aria-invalid={errors.contact ? true : undefined} aria-describedby={describe("contact", "review-contact-hint")} className={input} />
        <p id="review-contact-hint" className="text-sm text-muted">{fill(w.contactHint, { business })}</p>
        {error("contact")}
      </div>
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>
          Leave empty
          <input name="_hp" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      {problem && <p role="alert" className={errorStyle}>{problem}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn btn-primary" aria-disabled={status === "sending" || undefined}>{status === "sending" ? w.sending : w.send}</button>
        <button type="button" className="btn btn-outline" onClick={onClose}>{w.cancel}</button>
      </div>
    </form>
  );
}
