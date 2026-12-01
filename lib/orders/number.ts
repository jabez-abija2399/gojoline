/**
 * Short order numbers people can say on the phone: "A-0001" … "A-9999", then "B-0001", per site.
 * Stored as the per-site sequence (1, 2, 3 …); shown with a letter for each 9,999.
 */
const PER_LETTER = 9_999;
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I or O (read as 1 and 0)
export const MAX_SEQ = PER_LETTER * LETTERS.length;

export function formatOrderNumber(seq: number): string {
  if (!Number.isInteger(seq) || seq < 1 || seq > MAX_SEQ) throw new Error("order number out of range");
  const letter = LETTERS[Math.floor((seq - 1) / PER_LETTER)]!;
  return `${letter}-${String(((seq - 1) % PER_LETTER) + 1).padStart(4, "0")}`;
}

/** "A-0042", "a0042", "A 42" → 42; anything else → null. */
export function parseOrderNumber(raw: unknown): number | null {
  if (typeof raw !== "string") return null;
  const m = /^\s*([A-Za-z])[\s-]?(\d{1,4})\s*$/.exec(raw);
  if (!m) return null;
  const letter = LETTERS.indexOf(m[1]!.toUpperCase());
  const n = Number(m[2]);
  if (letter < 0 || n < 1) return null;
  return letter * PER_LETTER + n;
}

/** A stored number for display: never throws (a row past the range shows as "#<n>"). */
export function orderLabel(seq: number): string {
  return Number.isInteger(seq) && seq >= 1 && seq <= MAX_SEQ ? formatOrderNumber(seq) : `#${seq}`;
}
