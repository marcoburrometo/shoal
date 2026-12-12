import { market } from "@/server/market";
import { publicAquarium } from "@/server/store";

export async function GET() {
  return Response.json({ aquariums: (await market().listAquariums()).map(publicAquarium) });
}
