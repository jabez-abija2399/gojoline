// Shared by the server (the fallback sizer) and the chat box (the cost hint before sending),
// so it imports nothing: it ships to the browser.
import type { RequestSize } from "./credits";

// The gaps between words are bounded (same sentence, 80 characters) so a repeated word can't make
// a pattern scan the rest of the message again and again.
// Words that mean a whole-site job (several pages, a new design, start again). English and Amharic.
const LARGE = [
  /\bre-?design\b/i,
  /\bre-?build\b/i,
  /\bre-?do\b[^.!?\n]{0,80}\b(whole|entire|all)\b/i,
  /\bstart (over|again|from scratch)\b/i,
  /\bfrom scratch\b/i,
  /\b(whole|entire|complete(ly)?)\b[^.!?\n]{0,80}\b(site|website|design|look)\b/i,
  /\b(several|multiple|many|three|four|five|\d+)\s+(new\s+)?pages\b/i,
  /\bpages? for (each|every)\b/i,
  /\bnew (site|website)\b/i,
  /ሙሉ(ውን|ዉን)?\s*(ድረ-?ገጽ|ዌብሳይት|ዲዛይን|ገጽ)/,
  /እንደገና\s*(ሥራ|ስራ|ገንባ|ንደፍ|አዘጋጅ)/,
  /ከመጀመሪያው/,
  /ብዙ\s*ገጾች/,
  /አዲስ\s*ዲዛይን/,
  /ሁሉንም\s*(ገጾች|ቀይር|ለውጥ)/,
];

// A new page or section, or a bigger restyle.
const MEDIUM = [
  /\b(new|another|extra|separate)\s+(page|section|tab)\b/i,
  /\badd (a|an|the)?\s*(\w+\s+){0,2}(page|section)\b/i,
  /\b(page|section) (for|about|with)\b/i,
  /\bre-?style\b/i,
  /\b(change|new|update|refresh)\s+(the\s+)?(layout|design|style|look)\b/i,
  /\b(gallery|booking|order|menu|faq|testimonials?|team|pricing|blog)\s+(page|section)\b/i,
  /አዲስ\s*(ገጽ|ክፍል)/,
  /(ገጽ|ክፍል)\s*(ጨምር|አክል|ይጨምሩ|ያክሉ)/,
  /ዲዛይን(ኑን|ን)?\s*(ቀይር|ይቀይሩ)/,
  /አቀማመጥ/,
];

/**
 * The deterministic fallback when the classifier is slow or unavailable. It leans small: a
 * short tweak never costs more than one change unless it plainly asks for a page or a redesign.
 */
export function heuristicSize(raw: string): RequestSize {
  const text = raw.trim();
  if (LARGE.some((r) => r.test(text))) return "large";
  // Long, detailed requests are usually several changes in one.
  if (text.length > 1500) return "large";
  if (MEDIUM.some((r) => r.test(text))) return "medium";
  if (text.length > 600) return "medium";
  return "small";
}
