"use client";

import { useCallback, useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { PHASE_LABEL_IT, computeGrowth, getSpecies, type Aquarium, type FishRecord } from "@aq/domain";
import { authConfigured, idToken, signInWithGoogle, watchUser } from "@/lib/firebaseClient";

interface Me {
  fish: FishRecord[];
  aquariums: Aquarium[];
  guests: Array<{ aquariumId: string; fish: FishRecord[] }>;
  serverTime: number;
}

const ERR: Record<string, string> = { full: "Nessun posto libero.", entry_denied: "Vasca non accessibile.", incompatible: "Specie non compatibile.", forbidden: "Operazione non consentita.", bad_name: "Nome non valido." };

async function api(path: string, body?: unknown, method = "POST") {
  const token = await idToken();
  const res = await fetch(path, {
    method: body === undefined ? "GET" : method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { ok: res.ok, data: await res.json().catch(() => ({})) };
}

export function MyPage() {
  const [user, setUser] = useState<User | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [targets, setTargets] = useState<Array<{ id: string; name: string; occupiedSlots: number; capacity: number }>>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [m, list] = await Promise.all([api("/api/me"), fetch("/api/aquariums").then((r) => r.json())]);
    if (m.ok) setMe(m.data);
    setTargets(list.aquariums ?? []);
  }, []);

  useEffect(
    () =>
      watchUser((u) => {
        setUser(u);
        if (u) {
          // First login creates the public profile; an existing name is never overwritten.
          void api("/api/me/profile", { displayName: u.displayName ?? "utente" }).then(load);
        } else setMe(null);
      }),
    [load],
  );

  const act = async (path: string, body: unknown) => {
    const r = await api(path, body);
    setMsg(r.ok ? null : (ERR[r.data.error] ?? "Operazione non riuscita."));
    await load();
  };

  if (!authConfigured) return <main className="home"><p role="status">Accesso non configurato in questo ambiente.</p></main>;
  if (!user) return <main className="home"><h1>I miei pesci</h1><button onClick={() => signInWithGoogle()}>Accedi con Google</button></main>;

  return (
    <main style={{ maxWidth: 800, margin: "0 auto", padding: "1.5rem" }}>
      <p><a href="/aquariums">← Acquari</a></p>
      <h1>I miei pesci</h1>
      {msg && <p role="alert">{msg}</p>}
      {me && me.fish.length === 0 && <p>Non hai ancora pesci.</p>}
      <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: "0.75rem" }}>
        {me?.fish.map((f) => {
          const sp = getSpecies(f.speciesId);
          const g = computeGrowth(sp.growthProfiles[f.growthProfileVersion]!, f.bornAt, me.serverTime);
          return (
            <li key={f.id} className="panel" style={{ position: "static", borderRadius: 12 }}>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const name = String(new FormData(e.currentTarget).get("name") ?? "");
                  void act(`/api/fish/${f.id}/rename`, { name });
                }}
                className="row"
                style={{ marginTop: 0 }}
              >
                <input name="name" defaultValue={f.name} maxLength={30} aria-label={`Nome di ${f.name}`} />
                <button>Rinomina</button>
              </form>
              <p>{sp.name} · {PHASE_LABEL_IT[g.phase]} · {Math.round(g.progress * 100)}% · {f.aquariumId ? <a href={`/aquariums/${f.aquariumId}?fish=${f.id}`}>in vasca</a> : "in collezione"}</p>
              <label>
                Sposta in{" "}
                <select value={f.aquariumId ?? ""} onChange={(e) => void act(`/api/fish/${f.id}/move`, { toAquariumId: e.target.value || null })}>
                  <option value="">Collezione</option>
                  {targets.map((t) => (
                    <option key={t.id} value={t.id}>{t.name} ({t.occupiedSlots}/{t.capacity})</option>
                  ))}
                </select>
              </label>
            </li>
          );
        })}
      </ul>

      {me && me.aquariums.length > 0 && <h2>Le mie vasche</h2>}
      {me?.aquariums.map((a) => (
        <section key={a.id} className="panel" style={{ position: "static", borderRadius: 12, marginBottom: "0.75rem" }}>
          <h3><a href={`/aquariums/${a.id}`}>{a.name}</a> {a.status === "closed" && <span className="badge">chiusa</span>}</h3>
          <p>{a.occupiedSlots}/{a.capacity} posti</p>
          {a.status === "active" && (
            <>
              <div className="row">
                <button aria-pressed={a.entryPolicy === "open"} onClick={() => void act(`/api/aquariums/${a.id}/policy`, { policy: "open" })}>Ingresso aperto</button>
                <button aria-pressed={a.entryPolicy === "owner"} onClick={() => void act(`/api/aquariums/${a.id}/policy`, { policy: "owner" })}>Solo proprietario</button>
                <button
                  onClick={() => {
                    if (confirm("Chiudere la vasca? Tutti i pesci tornano ai rispettivi proprietari.")) void act(`/api/aquariums/${a.id}/close`, {});
                  }}
                >
                  Chiudi vasca
                </button>
              </div>
              <ul>
                {me.guests.find((g) => g.aquariumId === a.id)?.fish.filter((f) => f.ownerId !== a.ownerId).map((f) => (
                  <li key={f.id}>
                    {f.name} (@{f.ownerName}) <button onClick={() => void act(`/api/aquariums/${a.id}/remove-guest`, { fishId: f.id })}>Restituisci</button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      ))}
    </main>
  );
}
