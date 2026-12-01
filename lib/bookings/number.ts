/**
 * Booking numbers people can say on the phone: "B-0001" … "B-9999", then "B-10000" … "B-999999",
 * per site (orders are "A-0001": the letter tells them apart). Stored as the per-site sequence.
 */
export const MAX_BOOKING_SEQ = 999_999;

export function formatBookingNumber(seq: number): string {
  if (!Number.isInteger(seq) || seq < 1 || seq > MAX_BOOKING_SEQ) throw new Error("booking number out of range");
  return `B-${String(seq).padStart(4, "0")}`;
}

/** "B-0042", "b42", "B 0042" → 42; anything else → null. */
export function parseBookingNumber(raw: unknown): number | null {
  if (typeof raw !== "string") return null;
  const m = /^\s*[Bb][\s-]?(\d{1,6})\s*$/.exec(raw);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= MAX_BOOKING_SEQ ? n : null;
}

/** A stored number for display: never throws. */
export function bookingLabel(seq: number): string {
  return Number.isInteger(seq) && seq >= 1 && seq <= MAX_BOOKING_SEQ ? formatBookingNumber(seq) : `#${seq}`;
}
