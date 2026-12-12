"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PHASE_LABEL_IT, computeGrowth, getSpecies, type FishRecord } from "@aq/domain";
import { buildWorld, createDemoFish, dropFood, step, syncGrowthParams, type World } from "@aq/simulation-core";
import { Ambience } from "@/demo/audio";
import { RemoteRoom } from "@/demo/remoteRoom";
import { ShopPanel } from "./ShopPanel";

const WS_URL = process.env.NEXT_PUBLIC_SIMULATION_WS_URL;

const AquariumScene = dynamic(() => import("@aq/scene").then((m) => m.AquariumScene), { ssr: false });

const DAY = 86_400_000;
const TICK = 0.1;
const ACTIVITY_IT: Record<string, string> = { explore: "Esplora", school: "Nuota in banco", seekFood: "Cerca cibo", eat: "Mangia", rest: "Riposa", avoid: "Si allontana" };

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function formatAge(sec: number) {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  return d > 0 ? `${d} g ${h} h` : `${h} h ${Math.floor((sec % 3600) / 60)} min`;
}

export function DemoAquarium({ aquariumId }: { aquariumId: string }) {
  const [fish, setFish] = useState<FishRecord[]>([]);
  const worldRef = useRef<World | null>(null);
  const [ready, setReady] = useState(false);
  const [webgl, setWebgl] = useState(true);
  const [reduced, setReduced] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [followId, setFollowId] = useState<string | null>(null);
  const [cinematic, setCinematic] = useState(false);
  const [audioOn, setAudioOn] = useState(false);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [shiftDays, setShiftDays] = useState(0);
  const [, setTickUi] = useState(0);
  const [feedReadyAt, setFeedReadyAt] = useState(0);
  const shiftRef = useRef(0);
  const roomRef = useRef<RemoteRoom | null>(null);
  const [status, setStatus] = useState<string>(WS_URL ? "connecting" : "local");
  const ambience = useRef<Ambience | null>(null);

  shiftRef.current = shiftDays;
  const getServerNow = useCallback(() => (roomRef.current ? roomRef.current.serverNow() : Date.now() + shiftRef.current * DAY), []);

  useEffect(() => {
    setWebgl(hasWebGL());
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    ambience.current = new Ambience();
    const linked = new URLSearchParams(location.search).get("fish");
    if (WS_URL) {
      const room = new RemoteRoom(WS_URL, aquariumId, () => {
        worldRef.current = room.world;
        setStatus(room.error ?? room.status);
        if (room.world) {
          setFish(room.roster);
          if (linked && room.roster.some((x) => x.id === linked)) setSelectedId((cur) => cur ?? linked);
          setReady(true);
        }
      });
      roomRef.current = room;
      room.connect();
      return () => {
        room.close();
        ambience.current?.dispose();
      };
    }
    const now = Date.now();
    const f = createDemoFish(now);
    const w = buildWorld(f);
    syncGrowthParams(w, f, now);
    worldRef.current = w;
    setFish(f);
    if (linked && f.some((x) => x.id === linked)) setSelectedId(linked);
    setReady(true);
    return () => ambience.current?.dispose();
  }, [aquariumId]);

  // Fixed-step loop; paused while the page is hidden.
  useEffect(() => {
    if (!ready) return;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let growthAcc = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.25, (t - last) / 1000);
      last = t;
      if (document.hidden) return;
      acc += dt;
      growthAcc += dt;
      const w = worldRef.current;
      if (!w) return;
      if (roomRef.current) {
        roomRef.current.update(dt);
        acc = 0;
      }
      while (acc >= TICK) {
        step(w, TICK);
        acc -= TICK;
      }
      if (growthAcc > 1) {
        growthAcc = 0;
        syncGrowthParams(w, fish, getServerNow());
        setTickUi((n) => n + 1);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [ready, fish, getServerNow]);

  useEffect(() => {
    const onHidden = () => {
      if (document.hidden) void ambience.current?.stop().then(() => setAudioOn(false));
    };
    document.addEventListener("visibilitychange", onHidden);
    return () => document.removeEventListener("visibilitychange", onHidden);
  }, []);

  const toggleAudio = async () => {
    const a = ambience.current!;
    if (audioOn) {
      await a.stop();
      setAudioOn(false);
      localStorage.setItem("aq.audio", "0");
    } else {
      await a.start();
      setAudioOn(true);
      localStorage.setItem("aq.audio", "1");
    }
  };

  const feed = () => {
    const w = worldRef.current;
    if (!w || Date.now() < feedReadyAt) return;
    if (roomRef.current) {
      roomRef.current.feed((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 2);
      setFeedReadyAt(Date.now() + 10_000);
      return;
    }
    for (let i = 0; i < 4; i++) dropFood(w, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 2);
    setFeedReadyAt(Date.now() + 10_000);
  };

  const selected = useMemo(() => fish.find((f) => f.id === selectedId) ?? null, [fish, selectedId]);
  const selectedSim = selected ? worldRef.current?.fish.find((s) => s.id === selected.id) : null;
  const growth = selected ? computeGrowth(getSpecies(selected.speciesId).growthProfiles[selected.growthProfileVersion]!, selected.bornAt, getServerNow()) : null;
  const species = selected ? getSpecies(selected.speciesId) : null;

  const select = (id: string | null) => {
    setSelectedId(id);
    if (!id) setFollowId(null);
  };

  const share = async () => {
    if (!selected) return;
    const url = `${location.origin}/aquariums/${aquariumId}?fish=${selected.id}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      /* clipboard may be unavailable */
    }
  };

  const roster = (
    <nav className={`panel roster${rosterOpen ? " open" : ""}`} aria-label="Abitanti">
      <h2>Abitanti ({fish.length}/25)</h2>
      <ul>
        {fish.map((f) => {
          const g = computeGrowth(getSpecies(f.speciesId).growthProfiles[f.growthProfileVersion]!, f.bornAt, getServerNow());
          return (
            <li key={f.id}>
              <button aria-pressed={selectedId === f.id} onClick={() => select(f.id)}>
                {f.name} · {getSpecies(f.speciesId).name} · {PHASE_LABEL_IT[g.phase]}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );

  return (
    <main>
      <div className="toolbar">
        <a href="/" style={{ alignSelf: "center", padding: "0 0.5rem" }}>← Home</a>
        <a href="/me" style={{ alignSelf: "center", padding: "0 0.5rem" }}>I miei pesci</a>
        <button aria-pressed={audioOn} onClick={toggleAudio}>{audioOn ? "Audio attivo" : "Attiva audio"}</button>
        <button aria-pressed={cinematic} onClick={() => setCinematic((c) => !c)}>Modalità cinematografica</button>
        <button onClick={feed} disabled={Date.now() < feedReadyAt}>Dai da mangiare</button>
        <button onClick={() => document.documentElement.requestFullscreen?.()}>Schermo intero</button>
        <button onClick={() => setRosterOpen((o) => !o)}>Abitanti</button>
        <button aria-pressed={shopOpen} onClick={() => setShopOpen((o) => !o)}>Acquista</button>
        <label style={{ padding: "0.3rem 0.6rem", display: "flex", gap: "0.5rem", alignItems: "center", borderRadius: 8 }}>
          Anteprima crescita (solo demo locale): +{shiftDays} g
          <input type="range" min={0} max={45} value={shiftDays} disabled={!!WS_URL} onChange={(e) => setShiftDays(Number(e.target.value))} />
        </label>
        <span className="badge" style={{ alignSelf: "center", background: "var(--panel)" }} role="status">{WS_URL ? `Server: ${status}` : "Simulazione locale"} · asset provvisori</span>
      </div>

      {webgl && ready ? (
        <div className="stage">
          <AquariumScene
            world={worldRef.current!}
            fish={fish}
            getServerNow={getServerNow}
            selectedId={selectedId}
            followId={followId}
            cinematic={cinematic}
            reducedMotion={reduced}
            onSelect={select}
            onContextLost={() => setWebgl(false)}
          />
        </div>
      ) : (
        <div className="fallback" role="status">
          <p>{ready ? "La visualizzazione 3D non è disponibile su questo dispositivo. Puoi comunque esplorare gli abitanti dall'elenco." : "Caricamento…"}</p>
        </div>
      )}

      {roster}
      {shopOpen && <ShopPanel aquariumId={aquariumId} onClose={() => setShopOpen(false)} />}

      {selected && species && growth && (
        <aside className="panel side" aria-label={`Scheda di ${selected.name}`}>
          <h2>{selected.name}</h2>
          <dl>
            <dt>Specie</dt><dd>{species.name}</dd>
            <dt>Proprietario</dt><dd>@{selected.ownerName}</dd>
            <dt>Nato il</dt><dd>{new Date(selected.bornAt).toLocaleDateString("it-IT")}</dd>
            <dt>Età</dt><dd>{formatAge(growth.ageSeconds)}</dd>
            <dt>Fase</dt><dd>{PHASE_LABEL_IT[growth.phase]}</dd>
            <dt>Crescita</dt>
            <dd><progress value={growth.progress} max={1} aria-label="Progresso verso l'età adulta" /> {Math.round(growth.progress * 100)}%</dd>
            <dt>Attività</dt><dd>{selectedSim ? ACTIVITY_IT[selectedSim.activity] : "—"}</dd>
            <dt>Personalità</dt>
            <dd>
              curiosità {Math.round(selected.personality.curiosity * 100)}%, socievolezza {Math.round(selected.personality.sociability * 100)}%, timidezza {Math.round(selected.personality.shyness * 100)}%, attività {Math.round(selected.personality.activity * 100)}%
            </dd>
            <dt>Variante</dt><dd>{selected.variantId}</dd>
          </dl>
          <p style={{ color: "var(--muted)" }}>{species.description}</p>
          <div className="row">
            <button aria-pressed={followId === selected.id} onClick={() => setFollowId(followId === selected.id ? null : selected.id)}>Segui</button>
            <button onClick={share}>Condividi</button>
            <button onClick={() => select(null)}>Chiudi</button>
          </div>
        </aside>
      )}
    </main>
  );
}
