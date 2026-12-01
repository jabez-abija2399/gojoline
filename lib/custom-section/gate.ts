import { isAdmin } from "@/lib/billing/service";

export interface PilotUser {
  id: string;
  email: string | null;
  phone: string | null;
  emailVerified: boolean;
  phoneVerified: boolean;
}

const list = (v: string | undefined) => (v ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);

/**
 * Who may get custom sections (pilot, off by default): admins, and the people the founder lists
 * in CUSTOM_SECTIONS_USERS (user ids, or verified emails). CUSTOM_SECTIONS=off turns it off for
 * everyone, admins included.
 */
export function customSectionsAllowed(user: PilotUser | null, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!user || env.CUSTOM_SECTIONS === "off") return false;
  if (isAdmin(user, env)) return true;
  const allowed = list(env.CUSTOM_SECTIONS_USERS);
  return allowed.includes(user.id.toLowerCase()) || (user.emailVerified && !!user.email && allowed.includes(user.email.toLowerCase()));
}
