"use client";

import { useEffect, useRef, useState } from "react";
import type { User } from "firebase/auth";
import { PRODUCTS, SPECIES, type ProductType } from "@aq/domain";
import { authConfigured, idToken, signInWithGoogle, signOutUser, watchUser } from "@/lib/firebaseClient";

const ERRORS: Record<string, string> = {
  unauthenticated: "Accedi per acquistare.",
  payments_not_configured: "I pagamenti non sono ancora attivi.",
  full: "La vasca non ha abbastanza posti liberi.",
  entry_denied: "Questa vasca non accetta nuovi pesci.",
  incompatible: "Specie non compatibile con questo bioma.",
  bad_request: "Richiesta non valida.",
};

const euro = (c: number) => (c / 100).toLocaleString("it-IT", { style: "currency", currency: "EUR" });

export function ShopPanel({ aquariumId, onClose }: { aquariumId: string; onClose: () => void }) {
  const [user, setUser] = useState<User | null>(null);
  const [species, setSpecies] = useState("neon-tetra");
  const [product, setProduct] = useState<ProductType>("fish");
  const [tankName, setTankName] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // One key per intended purchase so a double click or retry never creates two orders.
  const key = useRef(crypto.randomUUID());

  useEffect(() => watchUser(setUser), []);

  const buy = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const token = await idToken();
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": key.current, ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ productId: product, speciesId: species, aquariumId: PRODUCTS[product].createsAquarium ? undefined : aquariumId, newTankName: tankName }),
      });
      const body = await res.json();
      if (res.ok && body.url) {
        location.href = body.url;
        return;
      }
      key.current = crypto.randomUUID();
      setMsg(ERRORS[body.error] ?? "Impossibile completare l'acquisto.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel roster" style={{ top: "auto", bottom: "0.75rem", maxHeight: "none" }} aria-label="Acquista">
      <h2>Acquista</h2>
      {!authConfigured ? (
        <p role="status">Accesso non configurato in questo ambiente.</p>
      ) : user ? (
        <p>
          {user.displayName ?? "Utente"} · <button onClick={() => signOutUser()}>Esci</button>
        </p>
      ) : (
        <button onClick={() => signInWithGoogle()}>Accedi con Google</button>
      )}
      <label>
        Specie
        <select value={species} onChange={(e) => setSpecies(e.target.value)}>
          {Object.values(SPECIES).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · matura in {Math.round(s.growthProfiles[s.currentGrowthProfileVersion]!.maturitySeconds / 86400)} g
            </option>
          ))}
        </select>
      </label>
      <label>
        Prodotto
        <select value={product} onChange={(e) => setProduct(e.target.value as ProductType)}>
          {Object.values(PRODUCTS).map((p) => (
            <option key={p.id} value={p.id}>
              {p.createsAquarium ? `Nuova vasca (${p.capacity} posti) + ${p.quantity} pesci` : `${p.quantity} pesci`} · {euro(p.amountCents)}
            </option>
          ))}
        </select>
      </label>
      {PRODUCTS[product].createsAquarium && (
        <label>
          Nome vasca
          <input value={tankName} maxLength={40} onChange={(e) => setTankName(e.target.value)} />
        </label>
      )}
      <p style={{ color: "var(--muted)" }}>I pesci nascono avannotti e crescono nel tempo. Se la vasca si riempie prima del pagamento, i pesci vanno nella tua collezione.</p>
      <div className="row">
        <button onClick={buy} disabled={busy || !user}>Procedi al pagamento</button>
        <button onClick={onClose}>Chiudi</button>
      </div>
      {msg && <p role="alert">{msg}</p>}
    </section>
  );
}
