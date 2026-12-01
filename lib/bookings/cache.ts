import type { BookingSetup, BookingStore } from "./types";

/**
 * Open times are asked for on every sheet opening, so the public API reads a site's setup (30 s)
 * and its booked cells (5 s) through a small per-server cache; this server's own writes forget
 * the site at once. A booking itself always checks room in the database (the cache only shows).
 */
export class BookingReadCache {
  private setups = new Map<string, { at: number; value: Promise<BookingSetup> }>();
  private loads = new Map<string, { at: number; value: Promise<Map<string, number[]>> }>();
  constructor(
    private store: Pick<BookingStore, "publicSetup" | "load">,
    private now: () => number = Date.now,
    private ttl = { setup: 30_000, load: 5_000 },
  ) {}

  setup(projectId: string): Promise<BookingSetup> {
    return this.get(this.setups, projectId, this.ttl.setup, () => this.store.publicSetup(projectId));
  }

  load(projectId: string, from: string, to: string): Promise<Map<string, number[]>> {
    return this.get(this.loads, `${projectId}|${from}|${to}`, this.ttl.load, () => this.store.load(projectId, from, to));
  }

  forget(projectId: string) {
    this.setups.delete(projectId);
    for (const k of this.loads.keys()) if (k.startsWith(`${projectId}|`)) this.loads.delete(k);
  }

  private get<T>(map: Map<string, { at: number; value: Promise<T> }>, key: string, ttl: number, read: () => Promise<T>): Promise<T> {
    const hit = map.get(key);
    if (hit && this.now() - hit.at < ttl) return hit.value;
    if (map.size > 2000) map.clear();
    const value = read();
    map.set(key, { at: this.now(), value });
    value.catch(() => map.delete(key));
    return value;
  }
}
