/**
 * An account or phone number as people read it out: a 10-digit phone as 0911 234 567, other digit
 * runs in fours. Anything that isn't only digits and spaces is shown as the admin typed it.
 * Only for display: copy buttons copy the digits without spaces.
 */
export function groupDigits(value: string): string {
  const digits = value.replace(/\s+/g, "");
  if (!/^\d+$/.test(digits)) return value.trim();
  if (digits.length === 10 && digits.startsWith("0")) return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  return digits.replace(/(\d{4})(?=\d)/g, "$1 ");
}
