import { market } from "@/server/market";
import { authed } from "@/server/http";

export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  authed(req, async (uid) => ({ status: (await market().closeAquarium(uid, (await params).id)).status }));
