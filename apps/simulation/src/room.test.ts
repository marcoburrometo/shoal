import { afterEach, describe, expect, it } from "vitest";
import { computeGrowth, getSpecies } from "@aq/domain";
import { createDemoFish } from "@aq/simulation-core";
import type { ServerMessage } from "@aq/protocol";
import { InMemoryCheckpointStore } from "./checkpoint";
import { InMemoryLeaseStore } from "./lease";
import { Room } from "./room";

const T0 = 1_800_000_000_000;
const roster = createDemoFish(T0);
const rooms: Room[] = [];
afterEach(async () => {
  for (const r of rooms.splice(0)) await r.stop();
});

function mk(worker: string, clock: { t: number }, leases = new InMemoryLeaseStore(), checkpoints = new InMemoryCheckpointStore()) {
  const room = new Room({ roomId: "demo", workerId: worker, roster: async () => roster, leases, checkpoints, clock: () => clock.t, tickMs: 1_000_000 });
  rooms.push(room);
  return { room, leases, checkpoints };
}
const client = () => {
  const msgs: ServerMessage[] = [];
  return { msgs, send: (m: ServerMessage) => void msgs.push(m) };
};

describe("room", () => {
  it("announces roster changes to connected clients and simulates the new fish", async () => {
    const clock = { t: T0 };
    let current = roster.slice(0, 5);
    const room = new Room({ roomId: "demo", workerId: "A", roster: async () => current, leases: new InMemoryLeaseStore(), checkpoints: new InMemoryCheckpointStore(), clock: () => clock.t, tickMs: 1_000_000, rosterRefreshTicks: 1 });
    rooms.push(room);
    const c = client();
    await room.join(c);
    current = roster.slice(0, 7);
    await room.tick();
    const ev = c.msgs.find((m) => m.type === "event") as any;
    expect(ev.event.kind).toBe("rosterChanged");
    expect(ev.event.payload.roster).toHaveLength(7);
    expect(room.world!.fish).toHaveLength(7);
    current = roster.slice(0, 6);
    await room.tick();
    expect(room.world!.fish).toHaveLength(6);
  });

  it("lets a second worker take over only after the lease expires, with a higher epoch", async () => {
    const clock = { t: T0 };
    const a = mk("A", clock);
    expect(await a.room.start()).toBe(true);
    const b = mk("B", clock, a.leases, a.checkpoints);
    expect(await b.room.start()).toBe(false);
    clock.t += 6000;
    expect(await b.room.start()).toBe(true);
    expect(b.room.lease!.epoch).toBeGreaterThan(a.room.lease!.epoch);
  });

  it("stops simulating and asks clients to resync after losing the lease; stale checkpoints are rejected", async () => {
    const clock = { t: T0 };
    const a = mk("A", clock);
    const c = client();
    await a.room.join(c);
    clock.t += 6000;
    const b = mk("B", clock, a.leases, a.checkpoints);
    await b.room.start();
    await a.room.tick();
    expect(a.room.active || a.room.world).toBeFalsy();
    expect(c.msgs.some((m) => m.type === "resync")).toBe(true);
    await b.room.checkpoint();
    const stale = { schemaVersion: 1 as const, roomId: "demo", epoch: 1, tick: 9999, time: 0, savedAt: 0, fish: [] };
    expect(await a.checkpoints.save(stale)).toBe(false);
  });

  it("restores movement from a checkpoint while growth uses full elapsed time", async () => {
    const clock = { t: T0 };
    const a = mk("A", clock);
    const c = client();
    await a.room.join(c);
    for (let i = 0; i < 40; i++) await a.room.tick();
    const before = a.room.world!.fish[0]!.pos;
    const saved = { ...before };
    await a.room.leave(c); // hibernates and checkpoints
    expect(a.room.active).toBe(false);

    clock.t += 90 * 86_400_000;
    const b = mk("B", clock, a.leases, a.checkpoints);
    await b.room.start();
    expect(b.room.world!.fish[0]!.pos).toEqual(saved);
    const rec = roster.find((r) => r.id === b.room.world!.fish[0]!.id)!;
    const g = computeGrowth(getSpecies(rec.speciesId).growthProfiles[1]!, rec.bornAt, clock.t);
    expect(g.progress).toBe(1);
    expect(b.room.world!.fish[0]!.params.size).toBe(1);
  });

  it("sends identical snapshots to every client and enforces the feed cooldown", async () => {
    const clock = { t: T0 };
    const { room } = mk("A", clock);
    const c1 = client();
    const c2 = client();
    await room.join(c1);
    await room.join(c2);
    await room.tick();
    await room.tick();
    const s1 = c1.msgs.filter((m) => m.type === "snapshot");
    const s2 = c2.msgs.filter((m) => m.type === "snapshot");
    expect(s1.length).toBeGreaterThan(0);
    expect(s1).toEqual(s2);
    room.feed(c1, "a", 0, 0);
    room.feed(c1, "b", 0, 0);
    const results = c1.msgs.filter((m) => m.type === "commandResult") as Extract<ServerMessage, { type: "commandResult" }>[];
    expect(results.map((r) => r.ok)).toEqual([true, false]);
  });
});
