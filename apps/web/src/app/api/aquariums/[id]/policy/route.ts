import { MarketError } from "@aq/domain";
import { market } from "@/server/market";
import { authed } from "@/server/http";

export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  authed(req, async (uid, body) => {
    if (body.policy !== "open" && body.policy !== "owner") throw new MarketError("bad_request", "Invalid policy");
    return { entryPolicy: (await market().setEntryPolicy(uid, (await params).id, body.policy)).entryPolicy };
  });
