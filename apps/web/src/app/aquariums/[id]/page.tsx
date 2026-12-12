import { DemoAquarium } from "@/components/DemoAquarium";

export default async function AquariumPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DemoAquarium aquariumId={id} />;
}
