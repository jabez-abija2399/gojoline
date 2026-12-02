import { NextResponse } from "next/server";
import { z } from "zod";
import { emailSender } from "@/lib/providers/notify/pick";
import { testRoutesOpen } from "@/lib/server/test-routes";

const query = z.object({ to: z.email().max(200) });

/**
 * e2e only: the text of the last email the stand-in sender "sent" to an address (a site's
 * email-list confirmation, for example). 404 everywhere else (same rule as /api/test/answers).
 */
export async function GET(request: Request) {
  if (!testRoutesOpen()) return new NextResponse(null, { status: 404 });
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  // The memory sender (MemoryEmailSender) keeps what it sent; checked by shape, as route bundles don't share classes.
  const sent = (emailSender() as { sent?: { to: string; subject: string; text: string }[] } | null)?.sent;
  if (!parsed.success || !Array.isArray(sent)) return new NextResponse(null, { status: 404 });
  const last = sent.filter((m) => m.to === parsed.data.to).at(-1);
  return NextResponse.json({ subject: last?.subject ?? null, text: last?.text ?? null });
}
