import type { DayLoad } from "./slots";
import type { BookingSetup, BookingStore } from "./types";

/** A small least-recently-used map with a time limit per entry. */
class Lru<V> {
  private map = new Map<string, { at: number; value: Promise<V> }>();
  constructor(private max: number) {}
  get(key: string, ttl: number, now: number): Promise<V> | undefined {
    const hit = this.map.get(key);
    if (!hit || now - hit.at >= ttl) return undefined;
    // Used again: to the back of the queue.
    this.map.delete(key);
    this.map.set(key, hit);
    return hit.value;
  }
  set(key: string, value: Promise<V>, now: number) {
    this.map.delete(key);
    this.map.set(key, { at: now, value });
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value!);
    value.catch(() => this.map.get(key)?.value === value && this.map.delete(key));
  }
  delete(key: string) {
    this.map.delete(key);
  }
}

/**
 * Open times are asked for on every sheet opening, so the public API reads a site's setup (30 s)
 * and its booked places for the whole bookable horizon (5 s, one read per site, sliced in memory)
 * through a small per-server LRU cache; this server's own writes forget the site at once. A
 * booking itself always checks room in the database (the cache only shows).
 */
export class BookingReadCache {
  private setups: Lru<BookingSetup>;
  private loads: Lru<{ from: string; to: string; days: Map<string, DayLoad> }>;
  constructor(
    private store: Pick<BookingStore, "publicSetup" | "load">,
    private now: () => number = Date.now,
    private ttl = { setup: 30_000, load: 5_000 },
    size = 1000,
  ) {
    this.setups = new Lru(size);
    this.loads = new Lru(size);
  }

  setup(projectId: string): Promise<BookingSetup> {
    const now = this.now();
    const hit = this.setups.get(projectId, this.ttl.setup, now);
    if (hit) return hit;
    const value = this.store.publicSetup(projectId);
    this.setups.set(projectId, value, now);
    return value;
  }

  /** The days [from, to] of the site's horizon [today, last], read once for the whole horizon. */
  async load(projectId: string, horizon: { today: string; last: string }, from: string, to: string): Promise<Map<string, DayLoad>> {
    const now = this.now();
    let entry = this.loads.get(projectId, this.ttl.load, now);
    if (entry && ((await entry).from !== horizon.today || (await entry).to !== horizon.last)) entry = undefined;
    if (!entry) {
      entry = this.store.load(projectId, horizon.today, horizon.last).then((days) => ({ from: horizon.today, to: horizon.last, days }));
      this.loads.set(projectId, entry, now);
    }
    const { days } = await entry;
    return new Map([...days].filter(([d]) => d >= from && d <= to));
  }

  forget(projectId: string) {
    this.setups.delete(projectId);
    this.loads.delete(projectId);
  }
}
