import { notFound, redirect } from "next/navigation";
import { PHASE_LABEL_IT, computeGrowth, getSpecies } from "@aq/domain";
import { market } from "@/server/market";

export const dynamic = "force-dynamic";

export default async function FishPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const f = await market().getFish(id);
  if (!f) notFound();
  // Canonical link resolves to the current aquarium; in a collection we show the card without a position.
  if (f.aquariumId) redirect(`/aquariums/${f.aquariumId}?fish=${f.id}`);
  const sp = getSpecies(f.speciesId);
  const g = computeGrowth(sp.growthProfiles[f.growthProfileVersion]!, f.bornAt, Date.now());
  return (
    <main className="home">
      <h1>{f.name}</h1>
      <p>{sp.name} · di @{f.ownerName}</p>
      <p>{PHASE_LABEL_IT[g.phase]} · {Math.round(g.progress * 100)}% verso l&apos;età adulta</p>
      <p className="badge">In collezione, non in una vasca</p>
    </main>
  );
}
