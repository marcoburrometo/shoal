/**
 * Dev-only in-memory market store (single process, lost on restart).
 * The Firestore adapter replaces this and must run the same domain transitions inside transactions.
 */
import { DEFAULT_CAPACITY, createMarketStore, type MarketContext, type MarketStore } from "@aq/domain";
import { createDemoFish } from "@aq/simulation-core";
import { randomUUID } from "node:crypto";

const g = globalThis as unknown as { __market?: MarketStore };

export function getStore(): MarketStore {
  if (!g.__market) {
    const store = createMarketStore();
    store.aquariums.set("demo", { id: "demo", ownerId: "platform", name: "Barriera tropicale", biomeId: "tropical", capacity: DEFAULT_CAPACITY, occupiedSlots: 0, reservedSlots: 0, entryPolicy: "open", status: "active" });
    for (const f of createDemoFish(Date.now())) {
      store.fish.set(f.id, f);
      store.userNames.set(f.ownerId, f.ownerName);
    }
    store.aquariums.get("demo")!.occupiedSlots = store.fish.size;
    g.__market = store;
  }
  return g.__market;
}

export function context(): MarketContext {
  return { store: getStore(), now: Date.now(), newId: () => randomUUID(), random: Math.random };
}

/** Public projection: never exposes emails, payment data or internal ids beyond what pages need. */
export function publicAquarium(a: ReturnType<typeof getStore>["aquariums"] extends Map<string, infer T> ? T : never) {
  return { id: a.id, name: a.name, biomeId: a.biomeId, capacity: a.capacity, occupiedSlots: a.occupiedSlots, entryPolicy: a.entryPolicy, status: a.status };
}
