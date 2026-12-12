import { isStale, PROTOCOL_VERSION, type ClientMessage, type FishSnapshot, type ServerMessage } from "@aq/protocol";
import { buildWorld, reconcileRoster, syncGrowthParams, type World } from "@aq/simulation-core";
import type { FishRecord } from "@aq/domain";

export type RoomStatus = "connecting" | "live" | "reconnecting" | "error";

/** Client of the authoritative room: interpolates server snapshots, never invents events. */
export class RemoteRoom {
  world: World | null = null;
  roster: FishRecord[] = [];
  status: RoomStatus = "connecting";
  error: string | null = null;
  private ws: WebSocket | null = null;
  private last: { epoch: number; sequence: number } | null = null;
  private offset = 0;
  private targets = new Map<string, FishSnapshot>();
  private retry = 0;
  private closed = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private url: string, private roomId: string, private onChange: () => void) {}

  serverNow = () => Date.now() + this.offset;

  connect() {
    this.ws = new WebSocket(this.url);
    this.ws.onopen = () => {
      this.retry = 0;
      this.send({ type: "join", roomId: this.roomId, protocol: PROTOCOL_VERSION });
    };
    this.ws.onmessage = (e) => this.handle(JSON.parse(String(e.data)) as ServerMessage);
    this.ws.onclose = () => {
      if (this.closed) return;
      this.status = "reconnecting";
      this.onChange();
      this.timer = setTimeout(() => this.connect(), Math.min(10_000, 500 * 2 ** this.retry++));
    };
  }

  close() {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close();
  }

  feed(x: number, z: number) {
    this.send({ type: "feed", commandId: Math.random().toString(36).slice(2), x, z });
  }

  private send(m: ClientMessage) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  private handle(m: ServerMessage) {
    if (m.type === "error") {
      this.status = "error";
      this.error = m.error;
      return this.onChange();
    }
    if (m.type === "pong" || m.type === "commandResult") return;
    if (m.type === "event") {
      const roster = (m.event.payload as { roster?: FishRecord[] } | undefined)?.roster;
      if (m.event.kind === "rosterChanged" && roster && this.world) {
        this.roster = roster;
        reconcileRoster(this.world, roster);
        syncGrowthParams(this.world, roster, this.serverNow());
        this.onChange();
      }
      return;
    }
    if (m.type === "resync") {
      // Authoritative worker lost its lease: rejoin to get a full snapshot from the new one.
      this.last = null;
      this.status = "reconnecting";
      this.onChange();
      setTimeout(() => this.send({ type: "join", roomId: this.roomId, protocol: PROTOCOL_VERSION }), 500);
      return;
    }
    if (isStale(m.type === "joined" ? null : this.last, m)) return;
    this.last = { epoch: m.epoch, sequence: m.sequence };
    this.offset = m.serverTime - Date.now();
    if (m.type === "joined") {
      this.roster = m.roster;
      this.world = buildWorld(m.roster);
      syncGrowthParams(this.world, m.roster, this.serverNow());
      for (const s of m.fish) this.applySnapshot(s, true);
      this.status = "live";
      this.onChange();
    }
    if (!this.world) return;
    for (const s of m.fish) this.applySnapshot(s, false);
    this.world.food = m.food.map((f) => ({ id: f.id, pos: { x: f.p[0], y: f.p[1], z: f.p[2] } }));
  }

  private applySnapshot(s: FishSnapshot, snap: boolean) {
    const f = this.world?.fish.find((x) => x.id === s.id);
    if (!f) return;
    f.activity = s.activity;
    f.vel = { x: s.v[0], y: s.v[1], z: s.v[2] };
    this.targets.set(s.id, s);
    if (snap) f.pos = { x: s.p[0], y: s.p[1], z: s.p[2] };
  }

  /** Move rendered fish toward the latest authoritative position (smoothing, bounded extrapolation). */
  update(dt: number) {
    if (!this.world) return;
    const k = 1 - Math.exp(-8 * dt);
    for (const f of this.world.fish) {
      const t = this.targets.get(f.id);
      if (!t) continue;
      f.pos.x += (t.p[0] - f.pos.x) * k;
      f.pos.y += (t.p[1] - f.pos.y) * k;
      f.pos.z += (t.p[2] - f.pos.z) * k;
    }
  }
}
