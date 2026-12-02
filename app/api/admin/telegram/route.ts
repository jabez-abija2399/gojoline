import { z } from "zod";
import { json } from "@/lib/api/guard";
import { currentUser } from "@/lib/auth/session";
import { isAdmin } from "@/lib/billing/service";
import { sameOrigin } from "@/lib/builder/access";
import { services } from "@/lib/server/services";

/**
 * Admin → Settings → "Admin alerts on Telegram": an admin links their own Telegram (the owners'
 * deep-link flow, with a code marked admin), or turns alerts on or off for a chat already linked
 * to their account. Not an admin: the same answer as a missing route.
 */
async function setup(mutating: boolean) {
  if (mutating && !(await sameOrigin())) return { error: json(403, { error: "forbidden" }) } as const;
  const me = await currentUser();
  if (!me || !isAdmin(me)) return { error: new Response(null, { status: 404 }) } as const;
  const svc = services();
  if (!svc.telegram) return { error: json(503, { error: "unavailable" }) } as const;
  if (mutating && !(await svc.rateLimiter.hit(`admin-tg:${me.id}`, 20, 3_600_000)).allowed) return { error: json(429, { error: "too_many" }) } as const;
  return { me, telegram: svc.telegram } as const;
}

export async function GET() {
  const s = await setup(false);
  if ("error" in s) return s.error;
  const link = await s.telegram.store.byUser(s.me.id);
  return json(200, { linked: !!link, alerts: link?.adminAlerts === true, username: link?.username ?? null });
}

const body = z.object({ locale: z.enum(["en", "am"]) }).strict();

/** Turns alerts on for the admin's linked chat, or makes a one-time admin deep link to link one. */
export async function POST(request: Request) {
  const s = await setup(true);
  if ("error" in s) return s.error;
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json(400, { error: "invalid" });
  if (await s.telegram.store.setAdminAlerts(s.me.id, true)) return json(200, { alerts: true });
  const code = await s.telegram.store.createLinkCode(s.me.id, parsed.data.locale, { admin: true });
  return json(200, { url: `https://t.me/${s.telegram.username}?start=${code}` });
}

/** Turns admin alerts off; the chat stays linked for the admin's own sites. */
export async function DELETE() {
  const s = await setup(true);
  if ("error" in s) return s.error;
  await s.telegram.store.setAdminAlerts(s.me.id, false);
  return json(200, { alerts: false });
}
