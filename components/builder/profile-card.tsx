"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, Check, Pencil } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import { FEELS, MAX_FEELS, PROFILE_MAX, guessProfile, profileProblems, type BusinessProfile, type Feel } from "@/lib/builder/profile";

type Field = "name" | "trade" | "area" | "phone" | "telegram";
/** What the owner typed or picked on an earlier card in this visit: kept over new guesses. */
export type ProfileEdits = Partial<BusinessProfile>;

// The same look as components/ui/input.tsx, written out so this on-demand card doesn't pull it in.
const input =
  "min-h-11 w-full rounded-lg border border-input bg-white px-3 text-base text-ink placeholder:text-ink-muted focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-link aria-invalid:border-destructive";

/**
 * Before a site's first build: what the owner's message already says, as a card they can fix or
 * fill in, then "Build my site". Filled by simple rules (no AI call), so it shows at once.
 */
export function ProfileCard({ t, text, edits, onEdits, onBuild, onEdit }: { t: Messages["builder"]; text: string; edits: () => ProfileEdits; onEdits: (edits: ProfileEdits) => void; onBuild: (profile: BusinessProfile) => void; onEdit: () => void }) {
  const [profile, setProfile] = useState<BusinessProfile>(() => ({ ...guessProfile(text, (trade) => t.trades[trade]), ...edits() }));
  const [errors, setErrors] = useState<{ phone?: true; telegram?: true }>({});
  const titleRef = useRef<HTMLHeadingElement>(null);
  const refs = useRef<Partial<Record<Field, HTMLInputElement | null>>>({});
  const id = useId();

  // Read out and reachable at once: the card is the next step.
  useEffect(() => titleRef.current?.focus(), []);

  const change = (next: Partial<BusinessProfile>) => {
    setProfile((p) => ({ ...p, ...next }));
    onEdits({ ...edits(), ...next });
  };
  const set = (field: Field, value: string) => {
    change({ [field]: value });
    if (field === "phone" || field === "telegram") setErrors((e) => ({ ...e, [field]: undefined }));
  };
  const toggleFeel = (feel: Feel) => {
    const now = profile.feel.includes(feel) ? profile.feel.filter((f) => f !== feel) : profile.feel.length < MAX_FEELS ? [...profile.feel, feel] : profile.feel;
    change({ feel: now });
  };

  const submit = () => {
    const problems = profileProblems(profile);
    setErrors(problems);
    const first = problems.phone ? "phone" : problems.telegram ? "telegram" : null;
    if (first) return refs.current[first]?.focus();
    onBuild(profile);
  };

  const field = (name: Field, label: string, opts: { placeholder?: string; error?: string; ltr?: boolean; type?: string; autoComplete?: string; prefix?: string } = {}) => {
    const fid = `${id}-${name}`;
    return (
      <div className="flex min-w-0 flex-col gap-1">
        <label htmlFor={fid} className="text-sm font-medium text-ink">
          {label}
        </label>
        <div className="relative">
          {opts.prefix && (
            <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-ink-muted">
              {opts.prefix}
            </span>
          )}
          <input
            ref={(el) => {
              refs.current[name] = el;
            }}
            id={fid}
            type={opts.type ?? "text"}
            value={profile[name]}
            onChange={(e) => set(name, name === "telegram" ? e.target.value.replace(/^@/, "") : e.target.value)}
            maxLength={PROFILE_MAX[name]}
            placeholder={opts.placeholder}
            autoComplete={opts.autoComplete ?? "off"}
            enterKeyHint="next"
            aria-invalid={opts.error ? true : undefined}
            aria-describedby={opts.error ? `${fid}-error` : undefined}
            {...(opts.ltr ? { dir: "ltr", autoCapitalize: "none", autoCorrect: "off", spellCheck: false } : {})}
            className={`${input}${opts.ltr ? " text-start" : ""}${opts.prefix ? " ps-7" : ""}`}
          />
        </div>
        {opts.error && (
          <p id={`${fid}-error`} className="text-sm text-destructive">
            {opts.error}
          </p>
        )}
      </div>
    );
  };

  return (
    // The heading takes focus and is read out: the chat log needn't read the whole form as well.
    <section aria-labelledby={`${id}-title`} aria-live="off" className="msg-in flex w-full max-w-md flex-col gap-3 self-start rounded-2xl rounded-bl-sm border border-ink bg-white p-4">
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-title`} ref={titleRef} tabIndex={-1} className="font-semibold text-ink focus:outline-none">
          {t.profileTitle}
        </h2>
        <p className="text-sm text-ink-muted">{t.profileIntro}</p>
      </div>
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        // Enter in a box doesn't start the build (on phones it is the keyboard's "next"): only the button does.
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.target instanceof HTMLInputElement && e.target.type !== "checkbox") e.preventDefault();
        }}
      >
        {field("name", t.profileName, { autoComplete: "organization" })}
        <div className="grid gap-3 sm:grid-cols-2">
          {field("trade", t.profileTrade, { placeholder: t.profileTradePlaceholder })}
          {field("area", t.profileArea, { placeholder: t.profileAreaPlaceholder })}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {field("phone", t.profilePhone, { type: "tel", ltr: true, autoComplete: "tel", placeholder: t.profilePhonePlaceholder, error: errors.phone ? t.profilePhoneError : undefined })}
          {field("telegram", t.profileTelegram, { ltr: true, prefix: "@", placeholder: t.profileTelegramPlaceholder, error: errors.telegram ? t.profileTelegramError : undefined })}
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium text-ink">{t.profileFeel}</legend>
          <div className="flex flex-wrap gap-2">
            {FEELS.map((feel) => {
              const on = profile.feel.includes(feel);
              const full = !on && profile.feel.length >= MAX_FEELS;
              const look = on
                ? "cursor-pointer border-ink bg-ink text-white"
                : full
                  ? "cursor-not-allowed border-dashed border-line bg-white text-ink-muted"
                  : "cursor-pointer border-line bg-white text-ink hover:border-faint hover:bg-sunken";
              return (
                <label
                  key={feel}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors lg:min-h-9 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-link ${look}`}
                >
                  <input type="checkbox" className="sr-only" checked={on} disabled={full} onChange={() => toggleFeel(feel)} />
                  {on && <Check aria-hidden="true" className="size-4" />}
                  {t.feels[feel]}
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button type="submit" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-coral px-4 font-medium text-on-coral hover:bg-coral-hover">
            {t.profileBuild}
            <ArrowRight aria-hidden="true" className="size-4" />
          </button>
          <button type="button" onClick={onEdit} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-ink underline-offset-4 hover:underline lg:min-h-9">
            <Pencil aria-hidden="true" className="size-4" />
            {t.profileEdit}
          </button>
        </div>
      </form>
    </section>
  );
}
