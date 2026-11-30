"use client";

import { PartyPopper } from "lucide-react";

/** "Your site is ready": the first build's celebration, with a little confetti. */
export function ReadyCard({ title, body }: { title: string; body: string }) {
  return (
    <div className="msg-in relative flex shrink-0 gap-3 overflow-hidden rounded-2xl border border-line bg-ink p-4 text-white">
      <Confetti />
      <PartyPopper aria-hidden="true" className="relative mt-0.5 size-6 shrink-0 text-coral" />
      <div className="relative flex flex-col gap-1">
        <p className="font-display text-base font-semibold">{title}</p>
        <p className="text-sunken">{body}</p>
      </div>
    </div>
  );
}

const PIECES = [
  ["34px", "-22px", "220deg", "bg-coral"],
  ["70px", "30px", "-160deg", "bg-sunken"],
  ["108px", "-16px", "140deg", "bg-coral"],
  ["140px", "44px", "-200deg", "bg-white"],
  ["176px", "-8px", "180deg", "bg-coral"],
  ["206px", "36px", "-120deg", "bg-faint"],
  ["238px", "4px", "260deg", "bg-white"],
  ["90px", "58px", "90deg", "bg-coral"],
] as const;

/** A small burst from the party icon: decoration only, hidden under reduced motion. */
function Confetti() {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute start-7 top-7">
      {PIECES.map(([dx, dy, rot, color], i) => (
        <span key={i} className={`confetti-piece absolute size-2 rounded-[2px] ${color}`} style={{ "--dx": dx, "--dy": dy, "--rot": rot, animationDelay: `${i * 40}ms` } as React.CSSProperties} />
      ))}
    </span>
  );
}
