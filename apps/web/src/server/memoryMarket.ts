import { closeAquarium, createOrder, expireReservations, fulfillLatePayment, removeGuest, renameFish, setEntryPolicy, transferFish } from "@aq/domain";
import type { Market } from "./firestoreMarket";
import { context, getStore } from "./store";

/** Dev-only market over the in-memory store; same interface as the Firestore adapter. */
export const memoryMarket: Market = {
  listAquariums: async () => [...getStore().aquariums.values()].filter((a) => a.status === "active"),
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
