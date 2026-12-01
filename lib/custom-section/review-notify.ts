import { simpleEmail, type EmailSender } from "@/lib/providers/notify/email";
import type { CustomReview } from "./review";

export interface AdminNoticeDeps {
  email: EmailSender | null;
  appUrl: string;
  adminEmails: string[];
}

/** Tells admins (the same email path as payments) that a special section waits for their check. */
export async function noticeReviewWaiting(deps: AdminNoticeDeps, review: CustomReview): Promise<void> {
  if (!deps.email || deps.adminEmails.length === 0) return;
  const link = `${deps.appUrl}/en/admin?tab=special`;
  const names = review.sections.map((s) => s.name).join(", ");
  const body = simpleEmail({
    en: [`A special section is waiting for a check before ${review.slug} can publish: ${names}.`, `Review it: ${link}`],
    am: [`${review.slug} ከመታተሙ በፊት ልዩ ክፍል ማረጋገጫ እየጠበቀ ነው።`],
  });
  await Promise.all(deps.adminEmails.map((to) => deps.email!.send({ to, subject: `Special section to check: ${review.slug}`, ...body })));
}
