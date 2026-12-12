import { describe, expect, it } from "vitest";
import { MarketError, PRODUCTS, closeAquarium, createMarketStore, createOrder, expireReservations, fulfillLatePayment, fulfillPaidOrder, removeGuest, renameFish, transferFish, type Aquarium, type MarketContext } from "./index";

function setup() {
  const store = createMarketStore();
  let n = 0;
  const ctx: MarketContext = { store, now: 1_000_000, newId: () => `id${++n}`, random: () => ((n = n + 1) * 0.6180339) % 1 };
  const aq: Aquarium = { id: "aq1", ownerId: "owner", name: "Reef", biomeId: "tropical", capacity: 25, occupiedSlots: 0, reservedSlots: 0, entryPolicy: "open", status: "active" };
  store.aquariums.set(aq.id, aq);
  store.userNames.set("u1", "ugo");
  return { ctx, store };
}
const pay = (o: { id: string; amountCents: number; currency: string }, eventId = "evt1") => ({ eventId, orderId: o.id, amountCents: o.amountCents, currency: o.currency });
const buy = (ctx: MarketContext, userId: string, productId: "fish" | "fishPack5" | "newTank" = "fish", key = Math.random().toString()) =>
  createOrder(ctx, { userId, productId, speciesId: "neon-tetra", aquariumId: "aq1", newTankName: "Mia", idempotencyKey: key });

describe("purchase", () => {
  it("lets only one of two buyers take the last slot", () => {
    const { ctx, store } = setup();
    store.aquariums.set("aq1", { ...store.aquariums.get("aq1")!, occupiedSlots: 24 });
    buy(ctx, "u1");
    expect(() => buy(ctx, "u2")).toThrow(MarketError);
  });

  it("is idempotent on the checkout key and ignores replayed webhooks", () => {
    const { ctx, store } = setup();
    const a = buy(ctx, "u1", "fishPack5", "k1");
    expect(buy(ctx, "u1", "fishPack5", "k1").id).toBe(a.id);
    fulfillPaidOrder(ctx, pay(a));
    fulfillPaidOrder(ctx, pay(a));
    fulfillPaidOrder(ctx, pay(a, "evt2"));
    expect(store.fish.size).toBe(5);
    const aq = store.aquariums.get("aq1")!;
    expect(aq.occupiedSlots).toBe(5);
    expect(aq.reservedSlots).toBe(0);
  });

  it("rejects mismatched amounts and keeps bornAt stable", () => {
    const { ctx, store } = setup();
    const o = buy(ctx, "u1");
    expect(() => fulfillPaidOrder(ctx, { ...pay(o), amountCents: 1 })).toThrow(/match/);
    fulfillPaidOrder(ctx, pay(o));
    const born = [...store.fish.values()][0]!.bornAt;
    ctx.now += 5000;
    fulfillPaidOrder(ctx, pay(o, "evt9"));
    expect([...store.fish.values()][0]!.bornAt).toBe(born);
  });

  it("re-inserts a late payment if space remains, else delivers to the collection", () => {
    const { ctx, store } = setup();
    const o = buy(ctx, "u1");
    ctx.now += 31 * 60_000;
    expect(expireReservations(ctx)).toBe(1);
    expect(store.aquariums.get("aq1")!.reservedSlots).toBe(0);
    fulfillLatePayment(ctx, pay(o));
    expect([...store.fish.values()][0]!.aquariumId).toBe("aq1");

    const o2 = buy(ctx, "u1");
    ctx.now += 31 * 60_000;
    expireReservations(ctx);
    store.aquariums.set("aq1", { ...store.aquariums.get("aq1")!, occupiedSlots: 25 });
    const done = fulfillLatePayment(ctx, pay(o2, "evt2"));
    expect(done.deliveredToCollection).toBe(true);
    expect(store.fish.get(done.fishIds[0]!)!.aquariumId).toBeNull();
  });

  it("delivers to the collection when the aquarium closes before payment", () => {
    const { ctx, store } = setup();
    const o = buy(ctx, "u1");
    closeAquarium(ctx, "owner", "aq1");
    const done = fulfillPaidOrder(ctx, pay(o));
    expect(done.deliveredToCollection).toBe(true);
    expect(store.aquariums.get("aq1")!.occupiedSlots).toBe(0);
  });

  it("denies entry on owner-only aquariums but not for the owner", () => {
    const { ctx, store } = setup();
    store.aquariums.set("aq1", { ...store.aquariums.get("aq1")!, entryPolicy: "owner" });
    expect(() => buy(ctx, "u1")).toThrow(/accept/);
    expect(() => buy(ctx, "owner")).not.toThrow();
  });

  it("creates a tank with five fish exactly once", () => {
    const { ctx, store } = setup();
    const o = createOrder(ctx, { userId: "u1", productId: "newTank", speciesId: "angelfish", newTankName: "Mio", idempotencyKey: "t" });
    expect(o.amountCents).toBe(PRODUCTS.newTank.amountCents);
    fulfillPaidOrder(ctx, pay(o));
    fulfillPaidOrder(ctx, pay(o));
    const mine = [...store.aquariums.values()].filter((a) => a.ownerId === "u1");
    expect(mine).toHaveLength(1);
    expect(mine[0]!.occupiedSlots).toBe(5);
    expect([...store.fish.values()].filter((f) => f.ownerId === "u1")).toHaveLength(5);
  });
});

describe("ownership", () => {
  function withFish() {
    const s = setup();
    const o = buy(s.ctx, "u1");
    fulfillPaidOrder(s.ctx, pay(o));
    return { ...s, fishId: o.fishIds[0]! };
  }

  it("transfers keep bornAt and respect permissions", () => {
    const { ctx, store, fishId } = withFish();
    const born = store.fish.get(fishId)!.bornAt;
    expect(() => transferFish(ctx, "intruder", fishId, null)).toThrow(/owner/);
    transferFish(ctx, "u1", fishId, null);
    expect(store.aquariums.get("aq1")!.occupiedSlots).toBe(0);
    transferFish(ctx, "u1", fishId, "aq1");
    expect(store.fish.get(fishId)!.bornAt).toBe(born);
    expect(store.aquariums.get("aq1")!.occupiedSlots).toBe(1);
  });

  it("lets the aquarium owner return guests but not others", () => {
    const { ctx, store, fishId } = withFish();
    expect(() => removeGuest(ctx, "u1", fishId)).toThrow(MarketError);
    removeGuest(ctx, "owner", fishId);
    expect(store.fish.get(fishId)!.aquariumId).toBeNull();
    expect(store.fish.has(fishId)).toBe(true);
  });

  it("closing returns all guests and only the owner may rename", () => {
    const { ctx, store, fishId } = withFish();
    closeAquarium(ctx, "owner", "aq1");
    expect(store.fish.get(fishId)!.aquariumId).toBeNull();
    expect(() => renameFish(ctx, "owner", fishId, "x")).toThrow(MarketError);
    expect(renameFish(ctx, "u1", fishId, " Pippo ").name).toBe("Pippo");
  });
});
