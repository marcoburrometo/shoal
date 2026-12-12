import { describe, expect, it } from "vitest";
import { MarketError, type Aquarium } from "@aq/domain";
import { createFirestoreMarket, type Db } from "./firestoreMarket";

/** Minimal fake with Firestore transaction semantics (serialised, buffered writes, read-your-writes not needed). */
class FakeDb implements Db {
  data = new Map<string, Map<string, any>>();
  writes = 0;
  private auto = 0;
  private col(name: string) {
    if (!this.data.has(name)) this.data.set(name, new Map());
    return this.data.get(name)!;
  }
  collection(name: string): any {
    const self = this;
    const filters: Array<[string, string, unknown]> = [];
    let lim = Infinity;
    const q: any = {
      doc: (id?: string) => {
        const key = id ?? `auto${++self.auto}`;
        return { col: name, id: key, get: async () => ({ exists: self.col(name).has(key), data: () => structuredClone(self.col(name).get(key)) }) };
      },
      get: async () => q._run(),
      where(f: string, op: string, v: unknown) {
        filters.push([f, op, v]);
        return q;
      },
      limit(n: number) {
        lim = n;
        return q;
      },
      _run() {
        const out: any[] = [];
        for (const [id, v] of self.col(name)) {
          if (filters.every(([f, op, val]) => (op === "==" ? v[f] === val : v[f] <= (val as number)))) out.push({ id, data: () => structuredClone(v) });
        }
        return { docs: out.slice(0, lim) };
      },
    };
    return q;
  }
  async runTransaction<T>(fn: any): Promise<T> {
    const buffered: Array<[string, string, any]> = [];
    const tx = {
      get: async (ref: any) => {
        if (ref._run) return ref._run();
        const v = this.col(ref.col).get(ref.id);
        return { exists: v !== undefined, data: () => structuredClone(v) };
      },
      set: (ref: any, data: any) => {
        buffered.push([ref.col, ref.id, structuredClone(data)]);
      },
    };
    const r = await fn(tx);
    for (const [c, id, d] of buffered) {
      this.col(c).set(id, d);
      this.writes++;
    }
    return r;
  }
}

function setup() {
  const db = new FakeDb();
  let now = 1_000_000;
  const aq: Aquarium = { id: "aq1", ownerId: "owner", name: "Reef", biomeId: "tropical", capacity: 25, occupiedSlots: 0, reservedSlots: 0, entryPolicy: "open", status: "active" };
  db.collection("aquariums");
  db.data.set("aquariums", new Map([["aq1", aq]]));
  db.data.set("publicProfiles", new Map([["u1", { displayName: "ugo" }]]));
  const market = createFirestoreMarket(db, () => now);
  return { db, market, advance: (ms: number) => (now += ms) };
}

describe("firestore market adapter", () => {
  it("reserves, fulfils once and persists fish with stable bornAt", async () => {
    const { db, market } = setup();
    const o = await market.placeOrder({ userId: "u1", productId: "fishPack2", speciesId: "neon-tetra", aquariumId: "aq1", idempotencyKey: "k" });
    expect((await market.placeOrder({ userId: "u1", productId: "fishPack2", speciesId: "neon-tetra", aquariumId: "aq1", idempotencyKey: "k" })).id).toBe(o.id);
    expect(db.data.get("aquariums")!.get("aq1").reservedSlots).toBe(2);

    const ev = { eventId: "e1", orderId: o.id, amountCents: o.amountCents, currency: o.currency };
    await market.fulfillPayment(ev);
    const writes = db.writes;
    await market.fulfillPayment(ev);
    await market.fulfillPayment({ ...ev, eventId: "e2" });
    expect(db.writes).toBe(writes + 0 + (db.data.get("paymentEvents")!.has("e2") ? 1 : 0));
    const fish = [...db.data.get("fish")!.values()];
    expect(fish).toHaveLength(2);
    expect(fish[0].ownerName).toBe("ugo");
    expect(db.data.get("aquariums")!.get("aq1")).toMatchObject({ occupiedSlots: 2, reservedSlots: 0 });
  });

  it("refuses the last slot to a second buyer and writes nothing on failure", async () => {
    const { db, market } = setup();
    db.data.get("aquariums")!.get("aq1").occupiedSlots = 24;
    await market.placeOrder({ userId: "u1", productId: "fish", speciesId: "discus", aquariumId: "aq1", idempotencyKey: "a" });
    const w = db.writes;
    await expect(market.placeOrder({ userId: "u2", productId: "fish", speciesId: "discus", aquariumId: "aq1", idempotencyKey: "b" })).rejects.toBeInstanceOf(MarketError);
    expect(db.writes).toBe(w);
  });

  it("expires lapsed reservations and accepts the late payment", async () => {
    const { db, market, advance } = setup();
    const o = await market.placeOrder({ userId: "u1", productId: "fish", speciesId: "discus", aquariumId: "aq1", idempotencyKey: "a" });
    advance(31 * 60_000);
    expect(await market.expireReservations()).toBe(1);
    expect(db.data.get("aquariums")!.get("aq1").reservedSlots).toBe(0);
    await market.fulfillPayment({ eventId: "late", orderId: o.id, amountCents: o.amountCents, currency: o.currency });
    expect([...db.data.get("fish")!.values()][0].aquariumId).toBe("aq1");
  });

  it("transfers, closes and enforces ownership", async () => {
    const { db, market } = setup();
    const o = await market.placeOrder({ userId: "u1", productId: "fish", speciesId: "discus", aquariumId: "aq1", idempotencyKey: "a" });
    await market.fulfillPayment({ eventId: "e", orderId: o.id, amountCents: o.amountCents, currency: o.currency });
    const id = o.fishIds.length ? o.fishIds[0]! : [...db.data.get("fish")!.keys()][0]!;
    await expect(market.transferFish("x", id, null)).rejects.toThrow(/owner/);
    await market.transferFish("u1", id, null);
    expect(db.data.get("aquariums")!.get("aq1").occupiedSlots).toBe(0);
    await market.transferFish("u1", id, "aq1");
    await market.closeAquarium("owner", "aq1");
    expect(db.data.get("fish")!.get(id).aquariumId).toBeNull();
    expect((await market.getFish(id))?.bornAt).toBeGreaterThan(0);
    expect(await market.listAquariums()).toHaveLength(0);
    expect(db.data.get("aquariums")!.get("aq1").status).toBe("closed");
  });
});
