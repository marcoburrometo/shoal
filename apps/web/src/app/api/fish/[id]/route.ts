import { market } from "@/server/market";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const f = await market().getFish(id);
  if (!f) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json({ id: f.id, name: f.name, speciesId: f.speciesId, ownerName: f.ownerName, aquariumId: f.aquariumId, bornAt: f.bornAt, serverTime: Date.now() });
}
