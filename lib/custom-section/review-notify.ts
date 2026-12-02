import { alertAdmins, type AdminTelegramDeps } from "@/lib/admin/telegram-alerts";
import { simpleEmail, type EmailSender } from "@/lib/providers/notify/email";
import type { CustomReview } from "./review";

export interface AdminNoticeDeps {
  email: EmailSender | null;
  appUrl: string;
  adminEmails: string[];
  adminTelegram?: AdminTelegramDeps | null;
}

/** Tells admins (the same email path as payments) that a special section waits for their check. */
export async function noticeReviewWaiting(deps: AdminNoticeDeps, review: CustomReview): Promise<void> {
  const link = `${deps.appUrl}/en/admin?tab=special`;
  // Only our own words and the checked address: names and words the owner chose stay out of the email.
  const en = `A special section on ${review.slug} is waiting for a check.`;
  const am = `${review.slug} ከመታተሙ በፊት ልዩ ክፍል ማረጋገጫ እየጠበቀ ነው።`;
  const tasks: Promise<unknown>[] = [alertAdmins(deps.adminTelegram, { en, am, appUrl: deps.appUrl, path: "/admin?tab=special" })];
  if (deps.email && deps.adminEmails.length) {
    const body = simpleEmail({ en: [en, `Review it: ${link}`], am: [am] });
    tasks.push(...deps.adminEmails.map((to) => deps.email!.send({ to, subject: `Special section to check: ${review.slug}`, ...body })));
  }
  const results = await Promise.allSettled(tasks);
  const failed = results.find((r) => r.status === "rejected");
  if (failed) throw (failed as PromiseRejectedResult).reason;
}
