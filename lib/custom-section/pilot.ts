import { eq } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { user } from "@/lib/db/schema";
import { DbCustomSectionLog } from "./db-log";
import { customSectionsAllowed, type PilotUser } from "./gate";
import { MemoryCustomSectionLog, type CustomSectionLog } from "./log";

/** What the builder needs for the custom-section pilot: who gets the tool, and where tries are logged. */
export interface CustomSectionPilot {
  enabled(ownerId: string): Promise<boolean>;
  log: CustomSectionLog;
}

async function pilotUser(db: Database, id: string): Promise<PilotUser | null> {
  const [u] = await db.select({ email: user.email, emailVerified: user.emailVerified, phone: user.phoneNumber, phoneVerified: user.phoneNumberVerified }).from(user).where(eq(user.id, id)).limit(1);
  return u ? { id, email: u.email, emailVerified: u.emailVerified, phone: u.phone, phoneVerified: Boolean(u.phoneVerified) } : null;
}

/**
 * The pilot from env: off unless someone is allowed (admins, CUSTOM_SECTIONS_USERS). Without a
 * database only user ids in the list count (there's no verified email to check).
 */
export function customSectionPilot(env: NodeJS.ProcessEnv, db: Database | null): CustomSectionPilot {
  return {
    log: db ? new DbCustomSectionLog(db) : new MemoryCustomSectionLog(),
    async enabled(ownerId) {
      if (env.CUSTOM_SECTIONS === "off") return false;
      const found = db ? await pilotUser(db, ownerId) : { id: ownerId, email: null, phone: null, emailVerified: false, phoneVerified: false };
      return customSectionsAllowed(found, env);
    },
  };
}
