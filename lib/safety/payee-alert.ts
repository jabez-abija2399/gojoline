import { eq } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { user } from "@/lib/db/schema";
import { simpleEmail, type EmailSender } from "@/lib/providers/notify/email";
import { escapeHtml, type TelegramClient } from "@/lib/telegram/client";
import type { TelegramStore } from "@/lib/telegram/store";
import type { PayAccount } from "./payments";

const masked = (a: PayAccount) => `${a.kind === "other" ? a.name || "other" : a.kind} ···${a.account.slice(-4)}`;

/** The alert, in both languages: what changed, and what to do if it wasn't them. */
export function payeeAlertText(url: string, accounts: PayAccount[]) {
  const list = accounts.map(masked).join(", ");
  return {
    en: [`The payment account on your site ${url} changed to: ${list}.`, "If you didn't make this change, change your password now and tell us by replying to this message."],
    am: [`በድረ-ገጽዎ ${url} ላይ ያለው የክፍያ ሂሳብ ወደዚህ ተቀይሯል፦ ${list}።`, "ይህን ለውጥ ያላደረጉት እርስዎ ካልሆኑ፣ አሁኑኑ የይለፍ ቃልዎን ይቀይሩ፤ ለዚህ መልእክት መልስ በመስጠት ያሳውቁን።"],
  };
}

/** Sends the alert to every verified channel the owner has: email, and Telegram when linked. */
export function payeeAlert(deps: { db: Database | null; email: EmailSender | null; telegram: { store: TelegramStore; client: TelegramClient } | null }) {
  return async (ownerId: string, info: { url: string; accounts: PayAccount[] }) => {
    const text = payeeAlertText(info.url, info.accounts);
    const sends: Promise<unknown>[] = [];
    if (deps.db && deps.email) {
      const [u] = await deps.db.select({ email: user.email, verified: user.emailVerified }).from(user).where(eq(user.id, ownerId)).limit(1);
      if (u?.verified && !u.email.endsWith("@phone.gojoline.invalid")) sends.push(deps.email.send({ to: u.email, subject: "Your site's payment account changed · የክፍያ ሂሳብዎ ተቀይሯል", ...simpleEmail(text) }));
    }
    const link = await deps.telegram?.store.byUser(ownerId);
    if (link && deps.telegram) sends.push(deps.telegram.client.sendMessage(link.chatId, escapeHtml(text[link.locale].join("\n"))));
    await Promise.all(sends);
  };
}
