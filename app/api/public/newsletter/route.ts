import { z } from "zod";
import { ipAllowed } from "@/lib/cloud/ip-limit";
import { confirmSignup, leaveList } from "@/lib/cloud/newsletter";
import { resultQuery } from "@/lib/cloud/newsletter-result";
import { senderSecretOf } from "@/lib/cloud/sender";
import { reportError } from "@/lib/observability/report";
import { inBackground } from "@/lib/server/background";
import { clientIp } from "@/lib/server/request";
import { newsletterDeps, services } from "@/lib/server/services";

const form = z.object({ a: z.enum(["confirm", "leave"]), t: z.string().max(100), lang: z.enum(["en", "am"]) }).strict();

/**
 * The button on /[lang]/subscription (a plain form, no script): confirms a sign-up to a site's email
 * list or takes the address off it (lib/cloud/newsletter.ts), then goes back to the page with the
 * result and the site's address, signed (never the link's secret). A press, not the link itself, so mail
 * scanners that open links don't confirm anything.
 */
export async function POST(request: Request) {
  const data = await request.formData().catch(() => null);
  const parsed = form.safeParse(data ? Object.fromEntries([...data.entries()].filter(([, v]) => typeof v === "string")) : null);
  const lang = parsed.success ? parsed.data.lang : "en";
  // The site's name goes back signed (lib/cloud/newsletter-result.ts), never as plain text anyone could write.
  // A dead link says which kind it was (confirm or unsubscribe): each has its own words.
  const action = parsed.success ? parsed.data.a : "confirm";
  const back = (done: string, site = "") =>
    new Response(null, { status: 303, headers: { location: `/${lang}/subscription?${resultQuery(senderSecretOf(process.env.BETTER_AUTH_SECRET), done, site)}${done === "dead" ? `&a=${action}` : ""}`, "cache-control": "no-store" } });
  if (!parsed.success) return back("dead");
  if (!(await ipAllowed(services().rateLimiter, "newsletter-link", await clientIp(), 20).catch(() => false))) return back("busy");
  const base = newsletterDeps();
  if (!base) return back("dead");
  // The owner's alert goes out after the answer.
  const deps = { ...base, defer: (task: () => Promise<void>) => inBackground("newsletter alert failed", task) };
  try {
    const result = parsed.data.a === "confirm" ? await confirmSignup(deps, parsed.data.t) : await leaveList(deps, parsed.data.t);
    return result.ok ? back(parsed.data.a === "confirm" ? "confirmed" : "left", result.site) : back("dead");
  } catch (e) {
    reportError("newsletter link failed", e);
    return back("dead");
  }
}
