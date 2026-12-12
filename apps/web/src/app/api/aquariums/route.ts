import { getStore, publicAquarium } from "@/server/store";

export function GET() {
  const list = [...getStore().aquariums.values()].filter((a) => a.status === "active").map(publicAquarium);
  return Response.json({ aquariums: list });
}
