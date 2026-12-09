import type { FormField } from "./types";

/**
 * A date field that books something ahead (a pickup, delivery, appointment, stay or event), so it
 * can't be in the past. Decided by the field's name, and only for names that clearly say so: other
 * date fields ("last_visit", "purchase_date", a date of birth) may well be in the past.
 */
const FUTURE_DATE_NAME = /^(date|day)$|pick_?up|deliver|book|appoint|reserv|arriv|check_?in|check_?out|event_?date|order_?date|visit_?date|session_?date|start_?date_?wanted/i;

export function wantsFutureDate(field: Pick<FormField, "type" | "name">): boolean {
  return field.type === "date" && FUTURE_DATE_NAME.test(field.name) && !/birth|dob|born/i.test(field.name);
}

/** Whether "YYYY-MM-DD" is a real calendar day (not 2026-13-45). */
export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Today as YYYY-MM-DD in the visitor's own time zone: the earliest date such a field accepts. */
export function todayIso(now = new Date()): string {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

/**
 * "fieldDatePast" when a booking-like date is before `today` (YYYY-MM-DD; the visitor's own today
 * by default), else null. Unreadable values are left to the field's format check.
 */
export function dateProblem(field: Pick<FormField, "type" | "name">, value: string, today = todayIso()): "fieldDatePast" | null {
  if (!wantsFutureDate(field) || !isRealDate(value)) return null;
  return value < today ? "fieldDatePast" : null;
}

/**
 * Whether a number answer is outside its field's min/max, and which message says so. Shared by the
 * site's form (src/sections/Form.tsx) and Gojoline's server check (lib/cloud/forms.ts), so both
 * agree. Null when the answer is in range or the field has no limits.
 */
export function rangeProblem(field: Pick<FormField, "type" | "min" | "max">, value: string): "fieldRange" | "fieldMin" | "fieldMax" | null {
  if (field.type !== "number" || (field.min === undefined && field.max === undefined)) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const low = field.min !== undefined && n < field.min;
  const high = field.max !== undefined && n > field.max;
  // Limits are whole numbers: so is every answer (2.5 guests is no answer).
  if (!low && !high && Number.isInteger(n)) return null;
  return field.min !== undefined && field.max !== undefined ? "fieldRange" : low ? "fieldMin" : "fieldMax";
}

/** The hint under the label for a field with limits ("From 1 to 20"), or null. */
export function rangeHint(field: Pick<FormField, "type" | "min" | "max">): "fieldRangeHint" | "fieldMinHint" | "fieldMaxHint" | null {
  if (field.type !== "number") return null;
  if (field.min !== undefined && field.max !== undefined) return "fieldRangeHint";
  return field.min !== undefined ? "fieldMinHint" : field.max !== undefined ? "fieldMaxHint" : null;
}

/** Fills {min} and {max} in a range message. */
export const withRange = (message: string, field: Pick<FormField, "min" | "max">) => message.replace("{min}", String(field.min ?? "")).replace("{max}", String(field.max ?? ""));
