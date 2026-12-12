import { market } from "@/server/market";
import { authed } from "@/server/http";

export const GET = (req: Request) =>
  authed(req, async (uid) => {
    const m = market();
    const aquariums = await m.listAquariumsByOwner(uid);
    const guests = await Promise.all(aquariums.filter((a) => a.status === "active").map(async (a) => ({ aquariumId: a.id, fish: await m.listFishInAquarium(a.id) })));
    return { uid, fish: await m.listFishByOwner(uid), aquariums, guests, serverTime: Date.now() };
  });
