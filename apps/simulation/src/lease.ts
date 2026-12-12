export interface Lease {
  workerId: string;
  epoch: number;
  expiresAt: number;
}

/** Contract of the Firestore-backed lease (transactional compare-and-set). In-memory version for dev/tests. */
export interface LeaseStore {
  acquire(roomId: string, workerId: string, now: number, ttlMs: number): Promise<Lease | null>;
  renew(roomId: string, workerId: string, epoch: number, now: number, ttlMs: number): Promise<boolean>;
  release(roomId: string, workerId: string, epoch: number): Promise<void>;
}

export class InMemoryLeaseStore implements LeaseStore {
  private leases = new Map<string, Lease>();

  async acquire(roomId: string, workerId: string, now: number, ttlMs: number) {
    const cur = this.leases.get(roomId);
    if (cur && cur.expiresAt > now && cur.workerId !== workerId) return null;
    // Same worker re-acquiring keeps its epoch; takeover bumps it (fencing).
    const epoch = cur && cur.workerId === workerId && cur.expiresAt > now ? cur.epoch : (cur?.epoch ?? 0) + 1;
    const lease = { workerId, epoch, expiresAt: now + ttlMs };
    this.leases.set(roomId, lease);
    return lease;
  }

  async renew(roomId: string, workerId: string, epoch: number, now: number, ttlMs: number) {
    const cur = this.leases.get(roomId);
    if (!cur || cur.workerId !== workerId || cur.epoch !== epoch || cur.expiresAt <= now) return false;
    cur.expiresAt = now + ttlMs;
    return true;
  }

  async release(roomId: string, workerId: string, epoch: number) {
    const cur = this.leases.get(roomId);
    if (cur && cur.workerId === workerId && cur.epoch === epoch) this.leases.set(roomId, { ...cur, expiresAt: 0 });
  }
}
