import type { OrderAction, OrderActor, OrderStatus } from "./status";

/** One line as ordered: the item's key and its name and price from the published catalogue at that moment. */
export interface OrderLine {
  key: string;
  name: { en?: string; am?: string };
  unitMinor: number;
  qty: number;
}

export type PayMethod = "telebirr" | "cbe" | "other";
export type DeliveryMethod = "pickup" | "delivery";

/** What the customer gives (personal fields: visible to the owner only, cleared after the retention period). */
export interface OrderContact {
  method: DeliveryMethod;
  name: string;
  phone: string;
  address: string | null;
  note: string | null;
}

export interface OrderEvent {
  at: Date;
  actor: OrderActor;
  /** "placed", or the action taken. */
  kind: "placed" | OrderAction;
  from: OrderStatus | null;
  to: OrderStatus;
  /** A claim's transaction ID (null once the order is anonymised). */
  ref?: string | null;
}

/** The owner's view: everything, personal fields included (null once anonymised). */
export interface Order {
  id: string;
  projectId: string;
  seq: number;
  number: string;
  status: OrderStatus;
  lines: OrderLine[];
  currency: string;
  totalMinor: number;
  lang: "en" | "am" | null;
  method: DeliveryMethod;
  name: string | null;
  phone: string | null;
  address: string | null;
  note: string | null;
  txRef: string | null;
  txMethod: PayMethod | null;
  createdAt: Date;
  claimedAt: Date | null;
  confirmedAt: Date | null;
  paidAt: Date | null;
  readyAt: Date | null;
  deliveredAt: Date | null;
  cancelledAt: Date | null;
  anonymisedAt: Date | null;
}

export interface PlaceOrder {
  projectId: string;
  tokenHash: string;
  lines: OrderLine[];
  currency: string;
  totalMinor: number;
  lang: "en" | "am" | null;
  contact: OrderContact;
}

export type ChangeResult =
  | { ok: true; order: Order }
  | { ok: false; error: "not_found" | "not_allowed" | "wrong_status" | "too_many_claims" | "ref_changed"; status?: OrderStatus }
  | { ok: false; error: "ref_reused"; usedOn: string[]; status?: OrderStatus };

/** A customer may send (or correct) a transaction ID this many times per order. */
export const MAX_CLAIMS = 3;

/** A transaction ID as compared between orders: case, dashes and spaces don't make a new one. */
export const normRef = (ref: string) => ref.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** The owner's action, with what they saw: `seenRef` (compare-and-set; undefined skips it) and `reusedOk` (they ticked that one transfer pays both). */
export interface ActOptions {
  seenRef?: string | null;
  reusedOk?: boolean;
}

/**
 * Orders per site. Owner calls are scoped by owner and project (through `projects.owner_id`);
 * public calls need the order's token hash as well as its project and number.
 */
export interface OrderStore {
  /** Gives the order the site's next number in the same statement (no two orders share one). */
  place(input: PlaceOrder): Promise<Order>;
  /** The order behind a tracking link, or null (wrong number or token look the same). */
  byToken(projectId: string, seq: number, tokenHash: string): Promise<Order | null>;
  /** The customer's claim of a transfer (status machine applied in the statement). */
  claim(projectId: string, seq: number, tokenHash: string, ref: string, method: PayMethod): Promise<ChangeResult>;
  list(ownerId: string, projectId: string, opts?: { statuses?: readonly OrderStatus[]; limit?: number }): Promise<Order[]>;
  get(ownerId: string, projectId: string, seq: number): Promise<{ order: Order; events: OrderEvent[] } | null>;
  /**
   * The owner's confirm / ready / deliver / cancel. Confirming checks, in the same statement, that the
   * transaction ID is still the one the owner saw and (unless `reusedOk`) on no other order of the site.
   */
  act(ownerId: string, projectId: string, seq: number, action: OrderAction, opts?: ActOptions): Promise<ChangeResult>;
  /** An order number across the owner's sites (the bot): the sites that have it. */
  findProjects(ownerId: string, seq: number): Promise<string[]>;
  /** How many orders wait for the owner (new or payment to check). */
  waiting(ownerId: string, projectId: string): Promise<number>;
  /** Owner-scoped, one EXISTS: the site has had an order, or the limits refused some on `day`. */
  hasAny(ownerId: string, projectId: string, day: string): Promise<boolean>;
  /** Other orders of the site whose claimed transaction ID is `ref` (their numbers): one transfer used twice. */
  refUsedOn(projectId: string, ref: string, exceptSeq: number): Promise<string[]>;
  /** Owner-scoped: every transaction ID claimed on more than one order of the site, with those orders' numbers. */
  reusedRefs(ownerId: string, projectId: string): Promise<Map<string, string[]>>;
  /** Counts an order refused by the site's limits on this Addis day (the owner's "blocked orders" signal). */
  noteBlocked(projectId: string, day: string): Promise<void>;
  /** Owner-scoped: orders refused by the limits on this Addis day. */
  blockedOn(ownerId: string, projectId: string, day: string): Promise<number>;
  /** Clears personal fields of orders placed before `before`; returns how many. */
  anonymise(before: Date, limit?: number): Promise<number>;
}
