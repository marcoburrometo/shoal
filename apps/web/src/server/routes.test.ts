import { beforeAll, describe, expect, it } from "vitest";
import { getStore } from "./store";
import { GET as me } from "@/app/api/me/route";
import { POST as rename } from "@/app/api/fish/[id]/rename/route";
import { POST as move } from "@/app/api/fish/[id]/move/route";
import { POST as policy } from "@/app/api/aquariums/[id]/policy/route";
import { POST as removeGuest } from "@/app/api/aquariums/[id]/remove-guest/route";
import { POST as close } from "@/app/api/aquariums/[id]/close/route";

process.env.ALLOW_DEV_AUTH = "true";

const req = (user: string | null, body?: unknown, method = "POST") =>
  new Request("http://x/api", { method: body === undefined ? "GET" : method, headers: { ...(user ? { "x-dev-user": user } : {}), "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const p = (id: string) => ({ params: Promise.resolve({ id }) });

beforeAll(() => {
  const s = getStore();
  s.aquariums.set("mine", { id: "mine", ownerId: "u-host", name: "Mia", biomeId: "tropical", capacity: 2, occupiedSlots: 0, reservedSlots: 0, entryPolicy: "open", status: "active" });
});

describe("management routes", () => {
  it("requires authentication", async () => {
    expect((await me(req(null))).status).toBe(401);
  });

  it("lets only the owner rename, and validates names", async () => {
    expect((await rename(req("bruno", { name: "X" }), p("demo-1"))).status).toBe(403);
    expect((await rename(req("alice", { name: "" }), p("demo-1"))).status).toBe(400);
    const ok = await rename(req("alice", { name: " Lampo2 " }), p("demo-1"));
    expect(ok.status).toBe(200);
    expect((await ok.json()).name).toBe("Lampo2");
  });

  it("moves fish respecting capacity and ownership, and the host can return guests and close", async () => {
    expect((await move(req("bruno", { toAquariumId: "mine" }), p("demo-1"))).status).toBe(403);
    expect((await move(req("alice", { toAquariumId: "mine" }), p("demo-1"))).status).toBe(200);
    expect((await move(req("alice", { toAquariumId: "mine" }), p("demo-2"))).status).toBe(200);
    expect((await move(req("alice", { toAquariumId: "mine" }), p("demo-7"))).status).toBe(409); // full (2 slots)

    const mineBefore = await (await me(req("host"))).json();
    expect(mineBefore.guests[0].fish).toHaveLength(2);

    expect((await policy(req("alice", { policy: "owner" }), p("mine"))).status).toBe(403);
    expect((await policy(req("host", { policy: "nope" }), p("mine"))).status).toBe(409);
    expect((await policy(req("host", { policy: "owner" }), p("mine"))).status).toBe(200);
    expect((await move(req("alice", { toAquariumId: "mine" }), p("demo-7"))).status).toBe(409);

    expect((await removeGuest(req("alice", { fishId: "demo-1" }), p("mine"))).status).toBe(403);
    expect((await removeGuest(req("host", { fishId: "demo-1" }), p("demo"))).status).toBe(404);
    expect((await removeGuest(req("host", { fishId: "demo-1" }), p("mine"))).status).toBe(200);
    expect(getStore().fish.get("demo-1")!.aquariumId).toBeNull();

    expect((await close(req("alice", {}), p("mine"))).status).toBe(403);
    expect((await close(req("host", {}), p("mine"))).status).toBe(200);
    expect(getStore().fish.get("demo-2")!.aquariumId).toBeNull();
    expect(getStore().fish.has("demo-2")).toBe(true);
  });
});
