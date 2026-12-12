import { MarketError } from "@aq/domain";
import { market } from "@/server/market";
import { authed, str } from "@/server/http";

export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  authed(req, async (uid, body) => {
    const name = str(body.name, 30);
    if (!name) throw new MarketError("bad_name", "Invalid name");
    return { name: (await market().renameFish(uid, (await params).id, name)).name };
  });
