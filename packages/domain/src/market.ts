import { reserveSlots, confirmReservation, releaseReservation, freeSlots } from "./capacity";
import { getSpecies } from "./species";
import type { FishRecord, Personality } from "./types";

export const BUNDLE_FISH_COUNT = 5;
export const DEFAULT_CAPACITY = 25;
export const RESERVATION_TTL_MS = 30 * 60 * 1000;

export type ProductType = "fish" | "fishPack2" | "fishPack5" | "newTank";

/** Catalogue is server-side; prices are launch-time configuration, not forecasts. */
export interface Product {
  id: ProductType;
  quantity: number;
  amountCents: number;
  currency: "eur";
  createsAquarium: boolean;
  capacity: number;
}

export const PRODUCTS: Record<ProductType, Product> = {
  fish: { id: "fish", quantity: 1, amountCents: 300, currency: "eur", createsAquarium: false, capacity: 0 },
  fishPack2: { id: "fishPack2", quantity: 2, amountCents: 550, currency: "eur", createsAquarium: false, capacity: 0 },
  fishPack5: { id: "fishPack5", quantity: 5, amountCents: 1000, currency: "eur", createsAquarium: false, capacity: 0 },
  newTank: { id: "newTank", quantity: BUNDLE_FISH_COUNT, amountCents: 1900, currency: "eur", createsAquarium: true, capacity: DEFAULT_CAPACITY },
};

export type EntryPolicy = "open" | "owner";

export interface Aquarium {
  id: string;
  ownerId: string;
  name: string;
  biomeId: string;
  capacity: number;
  occupiedSlots: number;
  reservedSlots: number;
  entryPolicy: EntryPolicy;
  status: "active" | "closed";
}

export interface Reservation {
  id: string;
  aquariumId: string;
  orderId: string;
  slots: number;
  expiresAt: number;
  status: "active" | "confirmed" | "released";
}

export interface Order {
  id: string;
  userId: string;
  productId: ProductType;
  speciesId: string;
  variantId: string;
  aquariumId: string | null;
  newTankName?: string;
  quantity: number;
  amountCents: number;
  currency: string;
  reservationId: string | null;
  idempotencyKey: string;
  status: "pending" | "fulfilled" | "expired";
  /** Set once at first successful fulfilment; retries reuse it so bornAt never changes. */
  fulfilledAt: number | null;
  fishIds: string[];
  deliveredToCollection: boolean;
}

export interface MarketStore {
  aquariums: Map<string, Aquarium>;
  fish: Map<string, FishRecord>;
  orders: Map<string, Order>;
  reservations: Map<string, Reservation>;
  ordersByKey: Map<string, string>;
  paymentEvents: Set<string>;
  userNames: Map<string, string>;
}

export interface MarketContext {
  store: MarketStore;
  now: number;
  newId: () => string;
  random: () => number;
}

export function createMarketStore(): MarketStore {
  return { aquariums: new Map(), fish: new Map(), orders: new Map(), reservations: new Map(), ordersByKey: new Map(), paymentEvents: new Set(), userNames: new Map() };
}

export class MarketError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

const get = <T,>(m: Map<string, T>, id: string, code: string): T => {
  const v = m.get(id);
  if (!v) throw new MarketError(code, `${code}: ${id}`);
  return v;
};

function mintFish(ctx: MarketContext, order: Order, aquariumId: string | null, at: number): FishRecord {
  const sp = getSpecies(order.speciesId);
  const seed = Math.floor(ctx.random() * 2 ** 31);
  const r = () => ctx.random();
  const personality: Personality = { curiosity: r(), sociability: r(), shyness: r(), activity: r() };
  const rec: FishRecord = {
    id: ctx.newId(),
    ownerId: order.userId,
    ownerName: ctx.store.userNames.get(order.userId) ?? "utente",
    aquariumId,
    speciesId: order.speciesId,
    variantId: order.variantId,
    name: sp.name,
    seed,
    personality,
    bornAt: at,
    growthProfileVersion: sp.currentGrowthProfileVersion,
    joinedAt: aquariumId ? at : null,
  };
  ctx.store.fish.set(rec.id, rec);
  return rec;
}

function canEnter(aq: Aquarium, userId: string): boolean {
  return aq.status === "active" && (aq.entryPolicy === "open" || aq.ownerId === userId);
}

/** Step 1-3 of purchase: validate and atomically reserve slots; idempotent on idempotencyKey. */
export function createOrder(
  ctx: MarketContext,
  input: { userId: string; productId: ProductType; speciesId: string; variantId?: string; aquariumId?: string; newTankName?: string; idempotencyKey: string },
): Order {
  const { store, now } = ctx;
  const existing = store.ordersByKey.get(`${input.userId}:${input.idempotencyKey}`);
  if (existing) return store.orders.get(existing)!;

  const product = PRODUCTS[input.productId];
  if (!product) throw new MarketError("bad_product", "Unknown product");
  const species = getSpecies(input.speciesId);

  const order: Order = {
    id: ctx.newId(),
    userId: input.userId,
    productId: product.id,
    speciesId: input.speciesId,
    variantId: input.variantId ?? "standard",
    aquariumId: null,
    newTankName: input.newTankName,
    quantity: product.quantity,
    amountCents: product.amountCents,
    currency: product.currency,
    reservationId: null,
    idempotencyKey: input.idempotencyKey,
    status: "pending",
    fulfilledAt: null,
    fishIds: [],
    deliveredToCollection: false,
  };

  if (product.createsAquarium) {
    if (!input.newTankName?.trim() || input.newTankName.length > 40) throw new MarketError("bad_name", "Invalid aquarium name");
  } else {
    const aq = get(store.aquariums, input.aquariumId ?? "", "aquarium_not_found");
    if (!canEnter(aq, input.userId)) throw new MarketError("entry_denied", "Aquarium does not accept new fish");
    if (!species.biomeIds.includes(aq.biomeId)) throw new MarketError("incompatible", "Species incompatible with biome");
    if (freeSlots(aq) < product.quantity) throw new MarketError("full", "Not enough free slots");
    const next = reserveSlots(aq, product.quantity);
    store.aquariums.set(aq.id, { ...aq, reservedSlots: next.reservedSlots });
    const res: Reservation = { id: ctx.newId(), aquariumId: aq.id, orderId: order.id, slots: product.quantity, expiresAt: now + RESERVATION_TTL_MS, status: "active" };
    store.reservations.set(res.id, res);
    order.aquariumId = aq.id;
    order.reservationId = res.id;
  }
  store.orders.set(order.id, order);
  store.ordersByKey.set(`${input.userId}:${input.idempotencyKey}`, order.id);
  return order;
}

/** Webhook handler. Only a verified, matching payment event may call this. */
export function fulfillPaidOrder(ctx: MarketContext, event: { eventId: string; orderId: string; amountCents: number; currency: string }): Order {
  const { store, now } = ctx;
  const order = get(store.orders, event.orderId, "order_not_found");
  if (store.paymentEvents.has(event.eventId) || order.status === "fulfilled") {
    store.paymentEvents.add(event.eventId);
    return order;
  }
  if (event.amountCents !== order.amountCents || event.currency !== order.currency) {
    throw new MarketError("amount_mismatch", "Payment does not match the order");
  }
  store.paymentEvents.add(event.eventId);
  const at = order.fulfilledAt ?? now;
  order.fulfilledAt = at;

  const product = PRODUCTS[order.productId];
  if (product.createsAquarium) {
    const aq: Aquarium = { id: ctx.newId(), ownerId: order.userId, name: order.newTankName!.trim(), biomeId: "tropical", capacity: product.capacity, occupiedSlots: 0, reservedSlots: 0, entryPolicy: "open", status: "active" };
    aq.occupiedSlots = order.quantity;
    store.aquariums.set(aq.id, aq);
    order.aquariumId = aq.id;
    for (let i = 0; i < order.quantity; i++) order.fishIds.push(mintFish(ctx, order, aq.id, at).id);
  } else {
    let aq = store.aquariums.get(order.aquariumId!)!;
    const res = store.reservations.get(order.reservationId!)!;
    let placed = false;
    if (res.status === "active") {
      const next = confirmReservation(aq, order.quantity);
      store.aquariums.set(aq.id, { ...aq, ...next });
      res.status = "confirmed";
      placed = aq.status === "active";
      if (!placed) {
        // aquarium closed meanwhile: undo the confirmation
        const back = store.aquariums.get(aq.id)!;
        store.aquariums.set(aq.id, { ...back, occupiedSlots: back.occupiedSlots - order.quantity });
      }
    } else if (aq.status === "active" && canEnter(aq, order.userId) && freeSlots(aq) >= order.quantity) {
      // late payment after the reservation was released: atomic re-insert
      store.aquariums.set(aq.id, { ...aq, occupiedSlots: aq.occupiedSlots + order.quantity });
      res.status = "confirmed";
      placed = true;
    }
    aq = store.aquariums.get(order.aquariumId!)!;
    for (let i = 0; i < order.quantity; i++) order.fishIds.push(mintFish(ctx, order, placed ? aq.id : null, at).id);
    order.deliveredToCollection = !placed;
    if (!placed) order.aquariumId = null;
  }
  order.status = "fulfilled";
  return order;
}

/** Releases lapsed reservations by state transition; webhook may still win the race later. */
export function expireReservations(ctx: MarketContext): number {
  let n = 0;
  for (const res of ctx.store.reservations.values()) {
    if (res.status !== "active" || res.expiresAt > ctx.now) continue;
    const aq = ctx.store.aquariums.get(res.aquariumId)!;
    ctx.store.aquariums.set(aq.id, { ...aq, ...releaseReservation(aq, res.slots) });
    res.status = "released";
    const order = ctx.store.orders.get(res.orderId)!;
    if (order.status === "pending") order.status = "expired";
    n++;
  }
  return n;
}

/** Re-opens an expired order when a late payment arrives. */
export function fulfillLatePayment(ctx: MarketContext, event: Parameters<typeof fulfillPaidOrder>[1]): Order {
  const order = get(ctx.store.orders, event.orderId, "order_not_found");
  if (order.status === "expired") order.status = "pending";
  return fulfillPaidOrder(ctx, event);
}

/** Owner of the fish moves it between aquariums or the collection (null) in one step. */
export function transferFish(ctx: MarketContext, userId: string, fishId: string, toAquariumId: string | null): FishRecord {
  const { store, now } = ctx;
  const fish = get(store.fish, fishId, "fish_not_found");
  if (fish.ownerId !== userId) throw new MarketError("forbidden", "Only the owner can move this fish");
  if (fish.aquariumId === toAquariumId) return fish;
  if (toAquariumId) {
    const to = get(store.aquariums, toAquariumId, "aquarium_not_found");
    if (!canEnter(to, userId)) throw new MarketError("entry_denied", "Aquarium does not accept new fish");
    if (!getSpecies(fish.speciesId).biomeIds.includes(to.biomeId)) throw new MarketError("incompatible", "Species incompatible with biome");
    if (freeSlots(to) < 1) throw new MarketError("full", "No free slot");
    store.aquariums.set(to.id, { ...to, occupiedSlots: to.occupiedSlots + 1 });
  }
  if (fish.aquariumId) {
    const from = store.aquariums.get(fish.aquariumId)!;
    store.aquariums.set(from.id, { ...from, occupiedSlots: from.occupiedSlots - 1 });
  }
  fish.aquariumId = toAquariumId;
  fish.joinedAt = toAquariumId ? now : null;
  return fish;
}

/** Aquarium owner returns a guest to its owner's collection at no cost. Cannot destroy fish. */
export function removeGuest(ctx: MarketContext, actorId: string, fishId: string): FishRecord {
  const fish = get(ctx.store.fish, fishId, "fish_not_found");
  const aq = fish.aquariumId ? get(ctx.store.aquariums, fish.aquariumId, "aquarium_not_found") : null;
  if (!aq || aq.ownerId !== actorId) throw new MarketError("forbidden", "Only the aquarium owner can remove guests");
  ctx.store.aquariums.set(aq.id, { ...aq, occupiedSlots: aq.occupiedSlots - 1 });
  fish.aquariumId = null;
  fish.joinedAt = null;
  return fish;
}

export function renameFish(ctx: MarketContext, userId: string, fishId: string, name: string): FishRecord {
  const fish = get(ctx.store.fish, fishId, "fish_not_found");
  if (fish.ownerId !== userId) throw new MarketError("forbidden", "Only the owner can rename");
  const n = name.trim();
  if (!n || n.length > 30) throw new MarketError("bad_name", "Invalid name");
  fish.name = n;
  return fish;
}

export function setEntryPolicy(ctx: MarketContext, userId: string, aquariumId: string, policy: EntryPolicy): Aquarium {
  const aq = get(ctx.store.aquariums, aquariumId, "aquarium_not_found");
  if (aq.ownerId !== userId) throw new MarketError("forbidden", "Only the owner can change policy");
  const next = { ...aq, entryPolicy: policy };
  ctx.store.aquariums.set(aq.id, next);
  return next;
}

/** Archives the aquarium and returns every guest to its owner. Purchases are untouched. */
export function closeAquarium(ctx: MarketContext, userId: string, aquariumId: string): Aquarium {
  const aq = get(ctx.store.aquariums, aquariumId, "aquarium_not_found");
  if (aq.ownerId !== userId) throw new MarketError("forbidden", "Only the owner can close");
  for (const f of ctx.store.fish.values()) {
    if (f.aquariumId === aq.id) {
      f.aquariumId = null;
      f.joinedAt = null;
    }
  }
  const closed = { ...aq, status: "closed" as const, occupiedSlots: 0 };
  ctx.store.aquariums.set(aq.id, closed);
  return closed;
}
