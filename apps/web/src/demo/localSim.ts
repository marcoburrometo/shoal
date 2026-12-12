/**
 * PROVISIONAL (M1): the simulation runs locally in the browser, so each visitor
 * sees their own copy. M2 replaces this with the authoritative server protocol
 * (packages/protocol). Do not treat this as multiplayer.
 */
import { createRng, createWorld, spawnFish, step, type World } from "@aq/simulation-core";
import { computeGrowth, getSpecies, type FishRecord, type Personality } from "@aq/domain";

const DAY = 86_400_000;

function personalityFor(seed: number): Personality {
  const r = createRng(seed);
  return { curiosity: r(), sociability: r(), shyness: r(), activity: r() };
}

const NAMES = ["Lampo", "Perla", "Nemo", "Aria", "Corallo", "Bolla", "Ombra", "Zaffiro", "Luna", "Fiocco", "Sole", "Brezza", "Onda", "Riccio", "Mirto", "Nuvola"];

export function createDemoFish(now: number): FishRecord[] {
  const plan: Array<[string, number, string]> = [
    ["neon-tetra", 1, "alice"], ["neon-tetra", 5, "alice"], ["neon-tetra", 9, "bruno"], ["neon-tetra", 13, "bruno"], ["neon-tetra", 20, "chiara"], ["neon-tetra", 2, "chiara"],
    ["angelfish", 3, "alice"], ["angelfish", 12, "dario"], ["angelfish", 30, "dario"],
    ["discus", 4, "bruno"], ["discus", 15, "chiara"], ["discus", 40, "elena"],
  ];
  return plan.map(([speciesId, ageDays, owner], i) => {
    const seed = 1000 + i * 17;
    const species = getSpecies(speciesId);
    const bornAt = now - ageDays * DAY - i * 3_600_000;
    return {
      id: `demo-${i + 1}`,
      ownerId: `u-${owner}`,
      ownerName: owner,
      aquariumId: "demo",
      speciesId,
      variantId: "standard",
      name: NAMES[i % NAMES.length]!,
      seed,
      personality: personalityFor(seed),
      bornAt,
      growthProfileVersion: species.currentGrowthProfileVersion,
      joinedAt: bornAt + 3_600_000,
    };
  });
}

export function buildWorld(fish: FishRecord[]): World {
  const world = createWorld(undefined, 42);
  for (const f of fish) {
    const sp = getSpecies(f.speciesId);
    spawnFish(world, f.id, f.seed, {
      speciesId: f.speciesId,
      schooling: sp.schooling,
      personality: f.personality,
      maxSpeed: sp.maxSpeed,
      size: 1,
      adultLength: sp.adultLength,
      shelterSeeking: 0.5,
      roamRadius: 1,
    });
  }
  return world;
}

/** Push authoritative growth into simulation params (size, shyness, roaming). */
export function syncGrowthParams(world: World, fish: FishRecord[], serverNow: number): void {
  for (const f of fish) {
    const sim = world.fish.find((s) => s.id === f.id);
    if (!sim) continue;
    const sp = getSpecies(f.speciesId);
    const g = computeGrowth(sp.growthProfiles[f.growthProfileVersion]!, f.bornAt, serverNow);
    sim.params.size = g.sizeScale;
    sim.params.shelterSeeking = g.shelterSeeking;
    sim.params.roamRadius = g.roamRadius;
  }
}

export { step };
