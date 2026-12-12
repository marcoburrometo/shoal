import { MarketError } from "@aq/domain";
import { market } from "@/server/market";
import { authed, str } from "@/server/http";

export const POST = (req: Request) =>
  authed(req, async (uid, body) => {
    const name = str(body.displayName, 30)?.replace(/[<>]/g, "").trim();
    if (!name) throw new MarketError("bad_name", "Invalid display name");
    await market().ensureProfile(uid, name);
  });
