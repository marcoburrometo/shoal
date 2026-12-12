import type { FishActivity, FishRecord, LifePhase } from "@aq/domain";

/** Bump on any breaking change to the wire format. */
export const PROTOCOL_VERSION = 1;

export interface Envelope {
  v: typeof PROTOCOL_VERSION;
  roomId: string;
  epoch: number;
  sequence: number;
  serverTime: number;
}

export interface FishSnapshot {
  id: string;
  p: [number, number, number];
  v: [number, number, number];
  activity: FishActivity;
  phase: LifePhase;
}

export interface FoodSnapshot {
  id: number;
  p: [number, number, number];
}

export type ClientMessage =
  | { type: "join"; roomId: string; protocol: number }
  | { type: "feed"; commandId: string; x: number; z: number }
  | { type: "ping"; t: number };

export type ServerMessage =
  | (Envelope & { type: "joined"; roster: FishRecord[]; fish: FishSnapshot[]; food: FoodSnapshot[] })
  | (Envelope & { type: "snapshot"; fish: FishSnapshot[]; food: FoodSnapshot[] })
  | (Envelope & { type: "event"; event: { kind: string; entityId: string; payload?: unknown } })
  | (Envelope & { type: "commandResult"; commandId: string; ok: boolean; error?: string })
  | (Envelope & { type: "resync" })
  | { type: "pong"; t: number; serverTime: number }
  | { type: "error"; error: string };

/** Returns the newest-wins decision for a client: drop messages from older epochs or sequences. */
export function isStale(last: { epoch: number; sequence: number } | null, msg: { epoch: number; sequence: number }): boolean {
  if (!last) return false;
  if (msg.epoch !== last.epoch) return msg.epoch < last.epoch;
  return msg.sequence <= last.sequence;
}

export function parseClientMessage(raw: string): ClientMessage | null {
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!m || typeof m !== "object") return null;
  const o = m as Record<string, unknown>;
  switch (o.type) {
    case "join":
      return typeof o.roomId === "string" && o.roomId.length < 64 && typeof o.protocol === "number" ? { type: "join", roomId: o.roomId, protocol: o.protocol } : null;
    case "feed":
      return typeof o.commandId === "string" && o.commandId.length < 64 && Number.isFinite(o.x) && Number.isFinite(o.z) ? { type: "feed", commandId: o.commandId, x: o.x as number, z: o.z as number } : null;
    case "ping":
      return Number.isFinite(o.t) ? { type: "ping", t: o.t as number } : null;
    default:
      return null;
  }
}
