import { MarketError } from "@aq/domain";
import { market } from "@/server/market";
import { authed, str } from "@/server/http";

/** Moves a fish owned by the caller into an aquarium, or to the collection when `toAquariumId` is null. */
export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  authed(req, async (uid, body) => {
    const to = body.toAquariumId === null ? null : str(body.toAquariumId);
    if (body.toAquariumId !== null && !to) throw new MarketError("bad_request", "Invalid target");
    const f = await market().transferFish(uid, (await params).id, to);
    return { aquariumId: f.aquariumId };
  });
