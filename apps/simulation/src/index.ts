/** Authoritative simulation service: one Room per aquarium, guarded by a fenced lease. */
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import { PROTOCOL_VERSION, parseClientMessage, type ServerMessage } from "@aq/protocol";
import { createDemoFish } from "@aq/simulation-core";
import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { InMemoryCheckpointStore, type CheckpointStore } from "./checkpoint";
import { FirestoreCheckpointStore, FirestoreLeaseStore, firestoreRoster, type FsDb } from "./firestoreStores";
import { InMemoryLeaseStore, type LeaseStore } from "./lease";
import { Room, type Client } from "./room";

const port = Number(process.env.PORT ?? 8080);
const workerId = process.env.WORKER_ID ?? randomUUID();
const useFirestore = Boolean(process.env.FIREBASE_PROJECT_ID || process.env.FIRESTORE_EMULATOR_HOST);
let fsDb: FsDb | null = null;
if (useFirestore) {
  if (!getApps().length) initializeApp(process.env.FIRESTORE_EMULATOR_HOST ? { projectId: process.env.FIREBASE_PROJECT_ID ?? "demo-aq" } : { credential: applicationDefault(), projectId: process.env.FIREBASE_PROJECT_ID });
  fsDb = getFirestore() as unknown as FsDb;
} else if (process.env.NODE_ENV === "production") {
  throw new Error("Persistent store not configured: set FIREBASE_PROJECT_ID");
}
const leases: LeaseStore = fsDb ? new FirestoreLeaseStore(fsDb) : new InMemoryLeaseStore();
const checkpoints: CheckpointStore = fsDb ? new FirestoreCheckpointStore(fsDb) : new InMemoryCheckpointStore();
const rooms = new Map<string, Room>();
// Dev roster: stable birth timestamps so growth survives room hibernation.
const demoBorn = Date.now();
const demoRoster = createDemoFish(demoBorn);

function roomFor(id: string): Room | null {
  if (!fsDb && id !== "demo") return null;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
  let r = rooms.get(id);
  if (!r) {
    const roster = fsDb ? firestoreRoster(fsDb, id) : async () => demoRoster;
    r = new Room({ roomId: id, workerId, roster, leases, checkpoints, clock: Date.now });
    rooms.set(id, r);
  }
  return r;
}

const server = createServer((req, res) => {
  if (req.url === "/healthz") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, protocol: PROTOCOL_VERSION, rooms: rooms.size }));
    return;
  }
  res.writeHead(404).end();
});

const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 1024 });
wss.on("connection", (ws) => {
  const client: Client = { send: (m: ServerMessage) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(m)) };
  let room: Room | null = null;
  ws.on("message", async (data) => {
    const msg = parseClientMessage(data.toString());
    if (!msg) return client.send({ type: "error", error: "bad_message" });
    if (msg.type === "ping") return client.send({ type: "pong", t: msg.t, serverTime: Date.now() });
    if (msg.type === "join") {
      if (msg.protocol !== PROTOCOL_VERSION) return client.send({ type: "error", error: "protocol_mismatch" });
      const r = roomFor(msg.roomId);
      if (!r) return client.send({ type: "error", error: "room_not_found" });
      if (await r.join(client)) room = r;
      else client.send({ type: "error", error: "room_busy" });
      return;
    }
    if (msg.type === "feed" && room) room.feed(client, msg.commandId, msg.x, msg.z);
  });
  ws.on("close", () => void room?.leave(client));
});

server.listen(port, () => console.log(JSON.stringify({ msg: "simulation service listening", port, workerId })));

for (const sig of ["SIGTERM", "SIGINT"] as const) {
  process.on(sig, async () => {
    await Promise.all([...rooms.values()].map((r) => r.stop()));
    server.close(() => process.exit(0));
  });
}
