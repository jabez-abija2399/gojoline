import { eq } from "drizzle-orm";
import { isAdmin } from "@/lib/billing/service";
import type { Database } from "@/lib/db/client";
import { user } from "@/lib/db/schema";

interface Account {
  email: string;
  emailVerified?: boolean | null;
  phoneNumber?: string | null;
  phoneNumberVerified?: boolean | null;
}

const asAdmin = (a: Account | undefined, env: NodeJS.ProcessEnv) =>
  isAdmin(a ? { email: a.email.endsWith("@phone.gojoline.invalid") ? null : a.email, phone: a.phoneNumber ?? null, emailVerified: Boolean(a.emailVerified), phoneVerified: Boolean(a.phoneNumberVerified && a.phoneNumber) } : null, env);

/** Whether an account is an admin now (the same rule as the admin pages: lib/billing/service.ts isAdmin). */
export function adminCheck(db: Database | null, memoryAccounts: () => (Account & { id: string })[], env: NodeJS.ProcessEnv = process.env): (userId: string) => Promise<boolean> {
  return async (userId) => {
    if (!db) return asAdmin(memoryAccounts().find((a) => a.id === userId), env);
    const [row] = await db.select({ email: user.email, emailVerified: user.emailVerified, phoneNumber: user.phoneNumber, phoneNumberVerified: user.phoneNumberVerified }).from(user).where(eq(user.id, userId)).limit(1);
    return asAdmin(row, env);
  };
}
