import { escapeHtml, type TelegramClient } from "@/lib/telegram/client";
import type { TelegramStore } from "@/lib/telegram/store";

/**
 * Admin alerts on Telegram (beside the admin emails): each admin who linked their own Telegram
 * from Admin → Settings gets new feedback, payments to check and special sections to check. Every
 * chat is checked against the admin list (ADMIN_EMAILS / ADMIN_PHONES) when sending, so someone
 * removed from it gets nothing. Messages are short, in the admin's language, in our own words
 * (nothing an owner typed), escaped for Telegram's HTML.
 */
export interface AdminTelegramDeps {
  store: TelegramStore;
  client: TelegramClient;
  /** Whether the account is an admin now (verified email or phone on the admin list). */
  isAdmin: (userId: string) => Promise<boolean>;
}

export interface AdminAlert {
  en: string;
  am: string;
  /** Gojoline's address (no trailing slash) and the admin page under the admin's language, e.g. "/admin?tab=payments". */
  appUrl: string;
  path: string;
}

/** The admin page in the admin's own language. */
export const alertLink = (alert: AdminAlert, locale: "en" | "am") => `${alert.appUrl}/${locale}${alert.path}`;

/** Sends one alert to every admin chat; returns how many got it. Never throws. */
export async function alertAdmins(deps: AdminTelegramDeps | null | undefined, alert: AdminAlert): Promise<number> {
  if (!deps) return 0;
  const chats = await deps.store.adminChats().catch(() => []);
  const sent = await Promise.allSettled(
    chats.map(async (c) => {
      if (!(await deps.isAdmin(c.userId))) return false;
      const words = c.locale === "am" ? alert.am : alert.en;
      await deps.client.sendMessage(c.chatId, `${escapeHtml(words)}\n${escapeHtml(alertLink(alert, c.locale))}`);
      return true;
    }),
  );
  return sent.filter((r) => r.status === "fulfilled" && r.value).length;
}

const FEEDBACK_TYPES = {
  idea: { en: "an idea", am: "ሐሳብ" },
  problem: { en: "a problem", am: "ችግር" },
  praise: { en: "praise", am: "ምስጋና" },
  question: { en: "a question", am: "ጥያቄ" },
} as const;

/** New feedback from an owner: its kind and rating only (the words stay in Admin → Feedback). */
export function feedbackAlert(appUrl: string, feedback: { type: string; rating: number | null }): AdminAlert {
  const kind = FEEDBACK_TYPES[feedback.type as keyof typeof FEEDBACK_TYPES] ?? { en: "feedback", am: "አስተያየት" };
  const stars = feedback.rating ? ` (${feedback.rating}/5)` : "";
  return { en: `New feedback: ${kind.en}${stars}.`, am: `አዲስ አስተያየት፦ ${kind.am}${stars}።`, appUrl, path: "/admin?tab=feedback" };
}
