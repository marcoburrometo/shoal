import { describe, expect, it } from "vitest";
import { FirestoreCheckpointStore, FirestoreLeaseStore, firestoreRoster, type FsDb } from "./firestoreStores";

function fakeDb(): FsDb & { data: Map<string, any> } {
  const data = new Map<string, any>();
  const key = (c: string, id: string) => `${c}/${id}`;
  return {
    data,
    collection: (c: string) => ({
      doc: (id: string) => ({ id, c } as any),
      where: (f: string, _op: "==", v: unknown) => ({ get: async () => ({ docs: [...data.entries()].filter(([k, x]) => k.startsWith(c + "/") && x[f] === v).map(([, x]) => ({ data: () => x })) }) }),
    }),
    runTransaction: async (fn: any) => {
      const writes: Array<[string, any]> = [];
      const r = await fn({
        get: async (ref: any) => ({ exists: data.has(key(ref.c, ref.id)), data: () => structuredClone(data.get(key(ref.c, ref.id))) }),
        set: (ref: any, d: any) => writes.push([key(ref.c, ref.id), structuredClone(d)]),
      });
      for (const [k, d] of writes) data.set(k, d);
      return r;
    },
  };
}

describe("firestore lease/checkpoint stores", () => {
  it("fences with increasing epochs and refuses a live lease", async () => {
    const l = new FirestoreLeaseStore(fakeDb());
    const a = await l.acquire("r", "A", 0, 1000);
    expect(await l.acquire("r", "B", 500, 1000)).toBeNull();
    expect(await l.renew("r", "A", a!.epoch, 500, 1000)).toBe(true);
    const b = await l.acquire("r", "B", 2000, 1000);
    expect(b!.epoch).toBe(a!.epoch + 1);
    expect(await l.renew("r", "A", a!.epoch, 2100, 1000)).toBe(false);
  });

  it("rejects stale checkpoints and lists the room roster", async () => {
    const db = fakeDb();
    const c = new FirestoreCheckpointStore(db);
    const base = { schemaVersion: 1 as const, roomId: "r", time: 0, savedAt: 0, fish: [] };
    expect(await c.save({ ...base, epoch: 2, tick: 10 })).toBe(true);
    expect(await c.save({ ...base, epoch: 1, tick: 99 })).toBe(false);
    expect(await c.save({ ...base, epoch: 2, tick: 5 })).toBe(false);
    expect((await c.load("r"))!.tick).toBe(10);
    db.data.set("fish/f1", { id: "f1", aquariumId: "r" });
    db.data.set("fish/f2", { id: "f2", aquariumId: "other" });
    expect((await firestoreRoster(db, "r")()).map((f) => f.id)).toEqual(["f1"]);
  });
});
