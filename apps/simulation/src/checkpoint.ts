import type { FishActivity } from "@aq/domain";

export interface Checkpoint {
  schemaVersion: 1;
  roomId: string;
  epoch: number;
  tick: number;
  time: number;
  savedAt: number;
  fish: Array<{ id: string; p: [number, number, number]; v: [number, number, number]; activity: FishActivity; energy: number; hunger: number }>;
}

export interface CheckpointStore {
  load(roomId: string): Promise<Checkpoint | null>;
  /** Returns false when rejected because the epoch (or tick within the epoch) is older than what is stored. */
  save(cp: Checkpoint): Promise<boolean>;
}

export class InMemoryCheckpointStore implements CheckpointStore {
  private data = new Map<string, Checkpoint>();
  async load(roomId: string) {
    return this.data.get(roomId) ?? null;
  }
  async save(cp: Checkpoint) {
    const cur = this.data.get(cp.roomId);
    if (cur && (cp.epoch < cur.epoch || (cp.epoch === cur.epoch && cp.tick < cur.tick))) return false;
    this.data.set(cp.roomId, cp);
    return true;
  }
}
