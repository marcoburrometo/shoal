import { closeAquarium, createOrder, expireReservations, fulfillLatePayment, removeGuest, renameFish, setEntryPolicy, transferFish } from "@aq/domain";
import type { Market } from "./firestoreMarket";
import { context, getStore } from "./store";

/** Dev-only market over the in-memory store; same interface as the Firestore adapter. */
export const memoryMarket: Market = {
  listAquariums: async () => [...getStore().aquariums.values()].filter((a) => a.status === "active"),
  listAquariumsByOwner: async (o) => [...getStore().aquariums.values()].filter((a) => a.ownerId === o),
  listFishByOwner: async (o) => [...getStore().fish.values()].filter((f) => f.ownerId === o),
  listFishInAquarium: async (a) => [...getStore().fish.values()].filter((f) => f.aquariumId === a),
  ensureProfile: async (uid, name) => {
    const m = getStore().userNames;
    if (!m.has(uid)) m.set(uid, name);
  },
  getFish: async (id) => getStore().fish.get(id) ?? null,
  placeOrder: async (i) => createOrder(context(), i),
  fulfillPayment: async (e) => fulfillLatePayment(context(), e),
  expireReservations: async () => expireReservations(context()),
  transferFish: async (u, f, to) => transferFish(context(), u, f, to),
  removeGuest: async (a, f) => removeGuest(context(), a, f),
  renameFish: async (u, f, n) => renameFish(context(), u, f, n),
  setEntryPolicy: async (u, a, p) => setEntryPolicy(context(), u, a, p),
  closeAquarium: async (u, a) => closeAquarium(context(), u, a),
};
