import { MarketError } from "@aq/domain";
import { market } from "@/server/market";
import { authed, str } from "@/server/http";

export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  authed(req, async (uid, body) => {
    const fishId = str(body.fishId);
    if (!fishId) throw new MarketError("bad_request", "Invalid fish");
    const m = market();
    const current = await m.getFish(fishId);
    if (!current || current.aquariumId !== (await params).id) throw new MarketError("fish_not_found", "Fish is not in this aquarium");
    await m.removeGuest(uid, fishId);
  });
