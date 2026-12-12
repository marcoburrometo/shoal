/**
 * Firestore persistence for the market. Each operation loads the documents it needs inside a
 * transaction into a scratch MarketStore, runs the *same* pure domain transition used in tests,
 * then writes back only what changed. Reads always precede writes; transactions retry safely
 * because nothing external (Stripe) is called inside them.
 */
import {
  closeAquarium,
  createMarketStore,
  createOrder,
  expireReservations,
  fulfillLatePayment,
  removeGuest,
  renameFish,
  setEntryPolicy,
  transferFish,
  type Aquarium,
  type EntryPolicy,
  type FishRecord,
  type MarketContext,
  type MarketStore,
  type Order,
  type ProductType,
  type Reservation,
} from "@aq/domain";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Query {
  where(field: string, op: "==" | "<=", value: unknown): Query;
  limit(n: number): Query;
  get(): Promise<{ docs: Array<{ id: string; data(): any }> }>;
}
export interface Db {
  collection(name: string): Query & { doc(id?: string): { id: string; get(): Promise<{ exists: boolean; data(): any }> } };
  runTransaction<T>(fn: (tx: { get(ref: any): Promise<any>; set(ref: any, data: any): void }) => Promise<T>): Promise<T>;
}

const enc = (s: string) => encodeURIComponent(s);

type Tx = Parameters<Parameters<Db["runTransaction"]>[0]>[0];

class Session {
  readonly store: MarketStore = createMarketStore();
  private before = new Map<string, string>();
  private newEvents = new Set<string>();
  private newKeys = new Set<string>();

  constructor(private db: Db, private tx: Tx, readonly now: number) {}

  ctx(): MarketContext {
    return { store: this.store, now: this.now, newId: () => this.db.collection("_ids").doc().id, random: Math.random };
  }

  private async doc(col: string, id: string) {
    const snap = await this.tx.get(this.db.collection(col).doc(id));
    return snap.exists ? (snap.data() as any) : undefined;
  }

  private remember(col: string, id: string, v: unknown) {
    this.before.set(`${col}/${id}`, JSON.stringify(v));
  }

  async aquarium(id: string | null | undefined) {
    if (!id || this.store.aquariums.has(id)) return;
    const v = (await this.doc("aquariums", id)) as Aquarium | undefined;
    if (v) {
      this.store.aquariums.set(id, v);
      this.remember("aquariums", id, v);
    }
  }
  async fish(id: string) {
    if (this.store.fish.has(id)) return;
    const v = (await this.doc("fish", id)) as FishRecord | undefined;
    if (v) {
      this.store.fish.set(id, v);
      this.remember("fish", id, v);
    }
  }
  async order(id: string) {
    if (this.store.orders.has(id)) return;
    const v = (await this.doc("orders", id)) as Order | undefined;
    if (v) {
      this.store.orders.set(id, v);
      this.remember("orders", id, v);
    }
  }
  async reservation(id: string | null | undefined) {
    if (!id || this.store.reservations.has(id)) return;
    const v = (await this.doc("reservations", id)) as Reservation | undefined;
    if (v) {
      this.store.reservations.set(id, v);
      this.remember("reservations", id, v);
    }
  }
  async orderByKey(userId: string, key: string) {
    const k = `${userId}:${key}`;
    const v = await this.doc("orderKeys", enc(k));
    if (v) {
      this.store.ordersByKey.set(k, v.orderId);
      await this.order(v.orderId);
      await this.reservation(this.store.orders.get(v.orderId)?.reservationId);
    }
  }
  async paymentEvent(id: string) {
    if (await this.doc("paymentEvents", enc(id))) this.store.paymentEvents.add(id);
  }
  async userName(uid: string) {
    const v = await this.doc("publicProfiles", uid);
    if (v?.displayName) this.store.userNames.set(uid, v.displayName);
  }
  async fishInAquarium(aquariumId: string) {
    const snap = await this.tx.get(this.db.collection("fish").where("aquariumId", "==", aquariumId));
    for (const d of snap.docs as any[]) {
      if (!this.store.fish.has(d.id)) {
        this.store.fish.set(d.id, d.data());
        this.remember("fish", d.id, d.data());
      }
    }
  }
  async lapsedReservations(limit = 100) {
    const snap = await this.tx.get(this.db.collection("reservations").where("status", "==", "active").where("expiresAt", "<=", this.now).limit(limit));
    for (const d of snap.docs as any[]) {
      const r = d.data() as Reservation;
      this.store.reservations.set(d.id, r);
      this.remember("reservations", d.id, r);
      await this.aquarium(r.aquariumId);
      await this.order(r.orderId);
    }
  }

  markNewEvents(before: Set<string>) {
    for (const e of this.store.paymentEvents) if (!before.has(e)) this.newEvents.add(e);
  }

  flush() {
    const write = (col: string, id: string, v: unknown) => {
      if (this.before.get(`${col}/${id}`) !== JSON.stringify(v)) this.tx.set(this.db.collection(col).doc(id), v);
    };
    for (const [id, v] of this.store.aquariums) write("aquariums", id, v);
    for (const [id, v] of this.store.fish) write("fish", id, v);
    for (const [id, v] of this.store.orders) write("orders", id, v);
    for (const [id, v] of this.store.reservations) write("reservations", id, v);
    for (const [k, orderId] of this.store.ordersByKey) if (!this.before.has(`orderKeys/${enc(k)}`)) this.tx.set(this.db.collection("orderKeys").doc(enc(k)), { orderId });
    for (const e of this.newEvents) this.tx.set(this.db.collection("paymentEvents").doc(enc(e)), { processedAt: this.now });
  }
}

export interface Market {
  listAquariums(): Promise<Aquarium[]>;
  listAquariumsByOwner(ownerId: string): Promise<Aquarium[]>;
  listFishByOwner(ownerId: string): Promise<FishRecord[]>;
  listFishInAquarium(aquariumId: string): Promise<FishRecord[]>;
  /** Creates the public profile on first login; never overwrites an existing name. */
  ensureProfile(uid: string, displayName: string): Promise<void>;
  getFish(id: string): Promise<FishRecord | null>;
  placeOrder(input: { userId: string; productId: ProductType; speciesId: string; variantId?: string; aquariumId?: string; newTankName?: string; idempotencyKey: string }): Promise<Order>;
  fulfillPayment(event: { eventId: string; orderId: string; amountCents: number; currency: string }): Promise<Order>;
  expireReservations(): Promise<number>;
  transferFish(userId: string, fishId: string, toAquariumId: string | null): Promise<FishRecord>;
  removeGuest(actorId: string, fishId: string): Promise<FishRecord>;
  renameFish(userId: string, fishId: string, name: string): Promise<FishRecord>;
  setEntryPolicy(userId: string, aquariumId: string, policy: EntryPolicy): Promise<Aquarium>;
  closeAquarium(userId: string, aquariumId: string): Promise<Aquarium>;
}

export function createFirestoreMarket(db: Db, clock: () => number = Date.now): Market {
  async function run<T>(load: (s: Session) => Promise<void>, fn: (ctx: MarketContext) => T): Promise<T> {
    return db.runTransaction(async (tx) => {
      const s = new Session(db, tx, clock());
      await load(s);
      const events = new Set(s.store.paymentEvents);
      const result = fn(s.ctx()); // throws MarketError before any write
      s.markNewEvents(events);
      s.flush();
      return result;
    });
  }

  return {
    listAquariums: async () => (await db.collection("aquariums").where("status", "==", "active").limit(200).get()).docs.map((d) => d.data() as Aquarium),
    listAquariumsByOwner: async (o) => (await db.collection("aquariums").where("ownerId", "==", o).limit(100).get()).docs.map((d) => d.data() as Aquarium),
    listFishByOwner: async (o) => (await db.collection("fish").where("ownerId", "==", o).limit(500).get()).docs.map((d) => d.data() as FishRecord),
    listFishInAquarium: async (a) => (await db.collection("fish").where("aquariumId", "==", a).limit(100).get()).docs.map((d) => d.data() as FishRecord),
    ensureProfile: (uid, displayName) =>
      db.runTransaction(async (tx) => {
        const ref = db.collection("publicProfiles").doc(uid);
        if ((await tx.get(ref)).exists) return;
        tx.set(ref, { displayName, createdAt: clock() });
      }),
    getFish: async (id) => {
      const snap = await db.collection("fish").doc(id).get();
      return snap.exists ? (snap.data() as FishRecord) : null;
    },
    placeOrder: (i) =>
      run(
        async (s) => {
          await s.orderByKey(i.userId, i.idempotencyKey);
          await s.aquarium(i.aquariumId);
          await s.userName(i.userId);
        },
        (ctx) => createOrder(ctx, i),
      ),
    fulfillPayment: (e) =>
      run(
        async (s) => {
          await s.paymentEvent(e.eventId);
          await s.order(e.orderId);
          const o = s.store.orders.get(e.orderId);
          if (o) {
            await s.reservation(o.reservationId);
            await s.aquarium(o.aquariumId);
            await s.userName(o.userId);
          }
        },
        (ctx) => fulfillLatePayment(ctx, e),
      ),
    expireReservations: () => run((s) => s.lapsedReservations(), (ctx) => expireReservations(ctx)),
    transferFish: (userId, fishId, to) =>
      run(
        async (s) => {
          await s.fish(fishId);
          await s.aquarium(s.store.fish.get(fishId)?.aquariumId);
          await s.aquarium(to);
        },
        (ctx) => transferFish(ctx, userId, fishId, to),
      ),
    removeGuest: (actor, fishId) =>
      run(
        async (s) => {
          await s.fish(fishId);
          await s.aquarium(s.store.fish.get(fishId)?.aquariumId);
        },
        (ctx) => removeGuest(ctx, actor, fishId),
      ),
    renameFish: (userId, fishId, name) => run((s) => s.fish(fishId), (ctx) => renameFish(ctx, userId, fishId, name)),
    setEntryPolicy: (userId, aq, policy) => run((s) => s.aquarium(aq), (ctx) => setEntryPolicy(ctx, userId, aq, policy)),
    closeAquarium: (userId, aq) =>
      run(
        async (s) => {
          await s.aquarium(aq);
          await s.fishInAquarium(aq);
        },
        (ctx) => closeAquarium(ctx, userId, aq),
      ),
  };
}
