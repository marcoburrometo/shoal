/* eslint-disable @typescript-eslint/no-explicit-any */
import type { FishRecord } from "@aq/domain";
import type { Checkpoint, CheckpointStore } from "./checkpoint";
import type { Lease, LeaseStore } from "./lease";

export interface FsRef {
  id: string;
}
export interface FsDb {
  collection(name: string): { doc(id: string): FsRef; where(f: string, op: "==", v: unknown): { get(): Promise<{ docs: Array<{ data(): any }> }> } };
  runTransaction<T>(fn: (tx: { get(ref: any): Promise<{ exists: boolean; data(): any }>; set(ref: any, data: any): void }) => Promise<T>): Promise<T>;
}

/** Transactional compare-and-set lease. Taking over bumps the epoch (fencing token). */
export class FirestoreLeaseStore implements LeaseStore {
  constructor(private db: FsDb) {}
  private ref(roomId: string) {
    return this.db.collection("simulationLeases").doc(roomId);
  }

  acquire(roomId: string, workerId: string, now: number, ttlMs: number): Promise<Lease | null> {
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(this.ref(roomId));
      const cur = snap.exists ? (snap.data() as Lease) : null;
      if (cur && cur.expiresAt > now && cur.workerId !== workerId) return null;
      const epoch = cur && cur.workerId === workerId && cur.expiresAt > now ? cur.epoch : (cur?.epoch ?? 0) + 1;
      const lease = { workerId, epoch, expiresAt: now + ttlMs };
      tx.set(this.ref(roomId), lease);
      return lease;
    });
  }

  renew(roomId: string, workerId: string, epoch: number, now: number, ttlMs: number): Promise<boolean> {
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(this.ref(roomId));
      const cur = snap.exists ? (snap.data() as Lease) : null;
      if (!cur || cur.workerId !== workerId || cur.epoch !== epoch || cur.expiresAt <= now) return false;
      tx.set(this.ref(roomId), { ...cur, expiresAt: now + ttlMs });
      return true;
    });
  }

  release(roomId: string, workerId: string, epoch: number): Promise<void> {
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(this.ref(roomId));
      const cur = snap.exists ? (snap.data() as Lease) : null;
      if (cur && cur.workerId === workerId && cur.epoch === epoch) tx.set(this.ref(roomId), { ...cur, expiresAt: 0 });
    });
  }
}

/** Rejects checkpoints from older epochs, or older ticks within the same epoch. */
export class FirestoreCheckpointStore implements CheckpointStore {
  constructor(private db: FsDb) {}
  private ref(roomId: string) {
    return this.db.collection("simulationCheckpoints").doc(roomId);
  }
  async load(roomId: string): Promise<Checkpoint | null> {
    return this.db.runTransaction(async (tx) => {
      const s = await tx.get(this.ref(roomId));
      return s.exists ? (s.data() as Checkpoint) : null;
    });
  }
  save(cp: Checkpoint): Promise<boolean> {
    return this.db.runTransaction(async (tx) => {
      const s = await tx.get(this.ref(cp.roomId));
      const cur = s.exists ? (s.data() as Checkpoint) : null;
      if (cur && (cp.epoch < cur.epoch || (cp.epoch === cur.epoch && cp.tick < cur.tick))) return false;
      tx.set(this.ref(cp.roomId), cp);
      return true;
    });
  }
}

/** Roster of a room = fish currently assigned to that aquarium. */
export function firestoreRoster(db: FsDb, aquariumId: string): () => Promise<FishRecord[]> {
  return async () => (await db.collection("fish").where("aquariumId", "==", aquariumId).get()).docs.map((d) => d.data() as FishRecord);
}
