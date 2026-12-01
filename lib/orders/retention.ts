import type { OrderStore } from "./types";

/**
 * Customers' names, phones, addresses, notes and transaction IDs are cleared this long after the
 * order (decision 2026-12-01; Ethiopia's data-protection law needs the founder's legal check).
 * Lines, totals and statuses stay for the owner's books.
 */
export const ORDER_RETENTION_DAYS = 180;

/** The daily job's step: clears personal fields of orders past the retention period (in batches). */
export async function anonymiseOldOrders(store: Pick<OrderStore, "anonymise">, now: number, batches = 5): Promise<number> {
  const before = new Date(now - ORDER_RETENTION_DAYS * 86_400_000);
  let total = 0;
  for (let i = 0; i < batches; i++) {
    const n = await store.anonymise(before, 1000);
    total += n;
    if (n < 1000) break;
  }
  return total;
}
