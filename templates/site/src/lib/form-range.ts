import type { FormField } from "./types";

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
  if (!low && !high) return null;
  return field.min !== undefined && field.max !== undefined ? "fieldRange" : low ? "fieldMin" : "fieldMax";
}

/** Fills {min} and {max} in a range message. */
export const withRange = (message: string, field: Pick<FormField, "min" | "max">) => message.replace("{min}", String(field.min ?? "")).replace("{max}", String(field.max ?? ""));
