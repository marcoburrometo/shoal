import Link from "next/link";
import { getStore, publicAquarium } from "@/server/store";

export const dynamic = "force-dynamic";

export default function Directory() {
  const list = [...getStore().aquariums.values()].filter((a) => a.status === "active").map(publicAquarium);
  return (
    <main className="home" style={{ placeContent: "start center" }}>
      <h1>Acquari</h1>
      <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: "0.75rem" }}>
        {list.map((a) => (
          <li key={a.id}>
            <Link href={`/aquariums/${a.id}`}>{a.name}</Link> · {a.biomeId} · {a.occupiedSlots}/{a.capacity} posti{a.occupiedSlots >= a.capacity ? " (pieno)" : ""}
          </li>
        ))}
      </ul>
    </main>
  );
}
