/* Who sent a public request, for limits (no imports, so any public route module can use it). */

/**
 * The sender, for a site's limits: an IPv4 address, or an IPv6 /48 (one home or office network can
 * hold many /64s, so a /64 bucket would let one sender look like many).
 */
export function senderBucket(ip: string): string {
  if (!ip.includes(":")) return ip;
  // Expanded to eight groups first, so every way of writing an address gives the same /48.
  const clean = ip.toLowerCase().replace(/^\[|\]$/g, "").split("%")[0]!;
  const [head = "", tail] = clean.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${groups.slice(0, 3).map((g) => (parseInt(g || "0", 16) || 0).toString(16)).join(":")}::/48`;
}

/** The key senders' networks are hashed with: a server secret in production (never a default there). */
export function senderSecretOf(given: string | undefined): string {
  if (given) return given;
  // Production (not the local e2e run, which has no APP_DOMAIN) never falls back to a known key.
  const localTest = process.env.E2E === "1" && !process.env.APP_DOMAIN;
  if (process.env.NODE_ENV === "production" && !localTest) throw new Error("BETTER_AUTH_SECRET is needed to key senders");
  return "dev-only-booking-sender-key";
}
