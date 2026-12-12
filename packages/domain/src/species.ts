import type { SpeciesDefinition } from "./types";

const DAY = 86_400;

export const SPECIES: Record<string, SpeciesDefinition> = {
  "neon-tetra": {
    id: "neon-tetra",
    name: "Tetra neon",
    description: "Piccolo pesce di banco, vivace e socievole. Preferisce nuotare in gruppo.",
    schooling: true,
    biomeIds: ["tropical"],
    baseColor: "#2a6df4",
    accentColor: "#ff4d5a",
    adultLength: 0.5,
    maxSpeed: 1.6,
    assetVersion: "placeholder-1",
    placeholderAsset: true,
    currentGrowthProfileVersion: 1,
    growthProfiles: {
      1: { version: 1, maturitySeconds: 14 * DAY, juvenileAt: 0.25, frySize: 0.35, sizeCurve: 0.7, fryBodyRatio: 0.8, fryPigmentation: 0.25, fryShelterSeeking: 0.9, fryRoamRadius: 0.4 },
    },
  },
  angelfish: {
    id: "angelfish",
    name: "Pesce angelo",
    description: "Elegante e territoriale, nuota lento tra le piante e ama le zone riparate.",
    schooling: false,
    biomeIds: ["tropical"],
    baseColor: "#e8d27a",
    accentColor: "#2b2b2b",
    adultLength: 0.9,
    maxSpeed: 1.0,
    assetVersion: "placeholder-1",
    placeholderAsset: true,
    currentGrowthProfileVersion: 1,
    growthProfiles: {
      1: { version: 1, maturitySeconds: 21 * DAY, juvenileAt: 0.25, frySize: 0.3, sizeCurve: 0.8, fryBodyRatio: 0.75, fryPigmentation: 0.3, fryShelterSeeking: 0.85, fryRoamRadius: 0.35 },
    },
  },
  discus: {
    id: "discus",
    name: "Discus",
    description: "Disco maestoso e timido; cresce lentamente e predilige acque calme.",
    schooling: false,
    biomeIds: ["tropical"],
    baseColor: "#e0702e",
    accentColor: "#7a2f10",
    adultLength: 1.1,
    maxSpeed: 0.8,
    assetVersion: "placeholder-1",
    placeholderAsset: true,
    currentGrowthProfileVersion: 1,
    growthProfiles: {
      1: { version: 1, maturitySeconds: 30 * DAY, juvenileAt: 0.25, frySize: 0.25, sizeCurve: 0.85, fryBodyRatio: 0.7, fryPigmentation: 0.2, fryShelterSeeking: 0.95, fryRoamRadius: 0.3 },
    },
  },
};

export function getSpecies(id: string): SpeciesDefinition {
  const s = SPECIES[id];
  if (!s) throw new Error(`Unknown species: ${id}`);
  return s;
}
