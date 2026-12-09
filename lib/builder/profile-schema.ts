import { z } from "zod";
import { normalizePhone } from "@/lib/dashboard/phone";
import { cleanTelegram, FEELS, MAX_FEELS, PROFILE_MAX, type BusinessProfile } from "./profile";

/** The card the owner confirmed before the first build, checked again on the server. */
export const businessProfileSchema = z
  .object({
    name: z.string().trim().max(PROFILE_MAX.name),
    trade: z.string().trim().max(PROFILE_MAX.trade),
    area: z.string().trim().max(PROFILE_MAX.area),
    phone: z
      .string()
      .trim()
      .max(PROFILE_MAX.phone)
      .refine((v) => v === "" || normalizePhone(v) !== null),
    telegram: z
      .string()
      .trim()
      .max(PROFILE_MAX.telegram)
      .refine((v) => cleanTelegram(v) !== null),
    feel: z
      .array(z.enum(FEELS))
      .max(MAX_FEELS)
      .refine((f) => new Set(f).size === f.length),
  })
  .strict() satisfies z.ZodType<BusinessProfile>;
