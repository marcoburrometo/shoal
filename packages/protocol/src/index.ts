import type { FishActivity, LifePhase } from "@aq/domain";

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
  /** Growth is derived by clients from bornAt + serverTime; phase is sent for convenience. */
  phase: LifePhase;
}

export type ClientMessage =
  | { type: "join"; roomId: string; protocol: typeof PROTOCOL_VERSION }
  | { type: "ping"; t: number };

export type ServerMessage =
  | (Envelope & { type: "snapshot"; fish: FishSnapshot[] })
  | (Envelope & { type: "event"; event: { kind: string; entityId: string; payload?: unknown } })
  | (Envelope & { type: "commandResult"; commandId: string; ok: boolean; error?: string })
  | (Envelope & { type: "resync" })
  | { type: "pong"; t: number; serverTime: number };
