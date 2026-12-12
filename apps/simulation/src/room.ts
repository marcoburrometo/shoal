import { computeGrowth, getSpecies, type FishRecord } from "@aq/domain";
import { PROTOCOL_VERSION, type Envelope, type FishSnapshot, type ServerMessage } from "@aq/protocol";
import { buildWorld, dropFood, reconcileRoster, step, syncGrowthParams, type World } from "@aq/simulation-core";
import type { Checkpoint, CheckpointStore } from "./checkpoint";
import type { Lease, LeaseStore } from "./lease";

export interface Client {
  send(msg: ServerMessage): void;
}

export interface RoomOptions {
  roomId: string;
  workerId: string;
  roster: () => Promise<FishRecord[]>;
  leases: LeaseStore;
  checkpoints: CheckpointStore;
  clock: () => number;
  tickMs?: number;
  snapshotEvery?: number;
  checkpointMs?: number;
  leaseTtlMs?: number;
  feedCooldownMs?: number;
  rosterRefreshTicks?: number;
}

export class Room {
  readonly clients = new Set<Client>();
  world: World | null = null;
  roster: FishRecord[] = [];
  lease: Lease | null = null;
  sequence = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastCheckpoint = 0;
  private lastFeed = new Map<Client, number>();
  private readonly o: Required<Omit<RoomOptions, "roster" | "leases" | "checkpoints" | "clock" | "roomId" | "workerId">> & RoomOptions;

  constructor(options: RoomOptions) {
    this.o = { tickMs: 100, snapshotEvery: 2, checkpointMs: 60_000, leaseTtlMs: 5_000, feedCooldownMs: 10_000, rosterRefreshTicks: 50, ...options };
  }

  get active() {
    return this.timer !== null;
  }

  /** Acquires the lease and restores state. Returns false when another worker is authoritative. */
  async start(): Promise<boolean> {
    const now = this.o.clock();
    const lease = await this.o.leases.acquire(this.o.roomId, this.o.workerId, now, this.o.leaseTtlMs);
    if (!lease) return false;
    this.lease = lease;
    this.roster = await this.o.roster();
    this.world = buildWorld(this.roster);
    const cp = await this.o.checkpoints.load(this.o.roomId);
    if (cp) this.restore(cp);
    // Growth always uses full elapsed time, regardless of how much simulation state was recovered.
    syncGrowthParams(this.world, this.roster, now);
    this.lastCheckpoint = now;
    this.timer = setInterval(() => void this.tick(), this.o.tickMs);
    return true;
  }

  private restore(cp: Checkpoint) {
    const w = this.world!;
    w.time = cp.time;
    w.tick = cp.tick;
    for (const s of cp.fish) {
      const f = w.fish.find((x) => x.id === s.id);
      if (!f) continue;
      f.pos = { x: s.p[0], y: s.p[1], z: s.p[2] };
      f.vel = { x: s.v[0], y: s.v[1], z: s.v[2] };
      f.activity = s.activity;
      f.energy = s.energy;
      f.hunger = s.hunger;
      f.nextDecisionAt = w.time;
    }
  }

  private makeCheckpoint(): Checkpoint {
    const w = this.world!;
    return {
      schemaVersion: 1,
      roomId: this.o.roomId,
      epoch: this.lease!.epoch,
      tick: w.tick,
      time: w.time,
      savedAt: this.o.clock(),
      fish: w.fish.map((f) => ({ id: f.id, p: [f.pos.x, f.pos.y, f.pos.z], v: [f.vel.x, f.vel.y, f.vel.z], activity: f.activity, energy: f.energy, hunger: f.hunger })),
    };
  }

  /** Single simulation step plus lease renewal; stops everything if the lease is lost. */
  async tick(): Promise<void> {
    if (!this.world || !this.lease) return;
    const now = this.o.clock();
    const ok = await this.o.leases.renew(this.o.roomId, this.o.workerId, this.lease.epoch, now, this.o.leaseTtlMs);
    if (!ok) {
      this.halt();
      for (const c of this.clients) c.send({ type: "resync", ...this.envelope() });
      return;
    }
    step(this.world, this.o.tickMs / 1000);
    if (this.world.tick % 50 === 0) syncGrowthParams(this.world, this.roster, now);
    if (this.world.tick % this.o.rosterRefreshTicks === 0) await this.refreshRoster();
    if (this.world.tick % this.o.snapshotEvery === 0) this.broadcast({ type: "snapshot", ...this.envelope(), fish: this.fishSnapshots(now), food: this.foodSnapshots() });
    if (now - this.lastCheckpoint >= this.o.checkpointMs) await this.checkpoint();
  }

  /** Picks up purchases, transfers and removals committed to the database and tells every client. */
  async refreshRoster(): Promise<void> {
    if (!this.world) return;
    const next = await this.o.roster();
    if (!this.world) return;
    const before = JSON.stringify(this.roster.map((r) => r.id).sort());
    if (before === JSON.stringify(next.map((r) => r.id).sort())) return;
    this.roster = next;
    reconcileRoster(this.world, next);
    syncGrowthParams(this.world, next, this.o.clock());
    this.broadcast({ type: "event", ...this.envelope(), event: { kind: "rosterChanged", entityId: this.o.roomId, payload: { roster: next } } });
  }

  async checkpoint(): Promise<void> {
    if (!this.world || !this.lease) return;
    this.lastCheckpoint = this.o.clock();
    await this.o.checkpoints.save(this.makeCheckpoint());
  }

  private halt() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.world = null;
    this.lease = null;
  }

  async stop(): Promise<void> {
    if (this.lease) {
      await this.checkpoint();
      await this.o.leases.release(this.o.roomId, this.o.workerId, this.lease.epoch);
    }
    this.halt();
  }

  async join(client: Client): Promise<boolean> {
    if (!this.active && !(await this.start())) return false;
    this.clients.add(client);
    const now = this.o.clock();
    client.send({ type: "joined", ...this.envelope(), roster: this.roster, fish: this.fishSnapshots(now), food: this.foodSnapshots() });
    return true;
  }

  /** Last client gone: save a checkpoint and hibernate. */
  async leave(client: Client): Promise<void> {
    this.clients.delete(client);
    this.lastFeed.delete(client);
    if (this.clients.size === 0 && this.active) await this.stop();
  }

  feed(client: Client, commandId: string, x: number, z: number): void {
    const now = this.o.clock();
    const last = this.lastFeed.get(client) ?? 0;
    const send = (ok: boolean, error?: string) => client.send({ type: "commandResult", ...this.envelope(), commandId, ok, error });
    if (!this.world) return send(false, "room_inactive");
    if (now - last < this.o.feedCooldownMs) return send(false, "cooldown");
    this.lastFeed.set(client, now);
    for (let i = 0; i < 4; i++) dropFood(this.world, x + (i - 1.5) * 0.15, z);
    send(true);
  }

  private envelope(): Envelope {
    return { v: PROTOCOL_VERSION, roomId: this.o.roomId, epoch: this.lease?.epoch ?? 0, sequence: ++this.sequence, serverTime: this.o.clock() };
  }

  private fishSnapshots(now: number): FishSnapshot[] {
    return this.world!.fish.map((f) => {
      const rec = this.roster.find((r) => r.id === f.id)!;
      const g = computeGrowth(getSpecies(rec.speciesId).growthProfiles[rec.growthProfileVersion]!, rec.bornAt, now);
      return { id: f.id, p: [f.pos.x, f.pos.y, f.pos.z], v: [f.vel.x, f.vel.y, f.vel.z], activity: f.activity, phase: g.phase };
    });
  }

  private foodSnapshots() {
    return this.world!.food.map((f) => ({ id: f.id, p: [f.pos.x, f.pos.y, f.pos.z] as [number, number, number] }));
  }

  private broadcast(msg: ServerMessage) {
    for (const c of this.clients) c.send(msg);
  }
}
