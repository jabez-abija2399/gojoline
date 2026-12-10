import type { RequestSize } from "./credits";
import { heuristicSize } from "./size-words";

export type SizeCredits = Record<RequestSize, number>;

/**
 * What the chat box says a message will use, before it is sent.
 * - free: a first build, while the owner has a free one left this month;
 * - usual: a small change, usually `n` changes;
 * - bigger: it looks bigger; the server sizes it again and asks before using more.
 * The server decides (with a model in production), so the hint is never worded as a promise of a
 * number it can't keep: a small change is "usually" its price, a bigger one gets no number at all.
 */
export type CostHint = { kind: "free" } | { kind: "usual"; n: number } | { kind: "bigger" };

/** The word list's guess; long messages are big without reading them (the hint runs as the owner types). */
export function guessSize(text: string): RequestSize {
  return text.length > 1500 ? "large" : heuristicSize(text);
}

export function costHint(text: string, opts: { hasSite: boolean; freeBuildLeft: boolean; sizeCredits: SizeCredits }): CostHint | null {
  const body = text.trim();
  if (!body) return null;
  if (!opts.hasSite) return opts.freeBuildLeft ? { kind: "free" } : { kind: "bigger" };
  return guessSize(body) === "small" ? { kind: "usual", n: opts.sizeCredits.small } : { kind: "bigger" };
}
