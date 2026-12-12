export type LifePhase = "fry" | "juvenile" | "adult";

export interface Personality {
  curiosity: number;
  sociability: number;
  shyness: number;
  activity: number;
}

export type FishActivity = "explore" | "school" | "seekFood" | "eat" | "rest" | "avoid";

export interface GrowthProfile {
  version: number;
  maturitySeconds: number;
  /** Fraction of maturity at which the juvenile phase begins. */
  juvenileAt: number;
  /** Size multiplier at birth relative to the adult size (0..1). */
  frySize: number;
  /** Exponent of the monotone size curve: progress^exp. <1 grows faster early. */
  sizeCurve: number;
  /** Body proportions: length stretch at birth relative to adult. */
  fryBodyRatio: number;
  /** Pigmentation saturation at birth relative to adult (0..1). */
  fryPigmentation: number;
  /** Behavioural modulation at birth, blended to 1 at adulthood. */
  fryShelterSeeking: number;
  fryRoamRadius: number;
}

export interface SpeciesDefinition {
  id: string;
  name: string;
  description: string;
  schooling: boolean;
  biomeIds: string[];
  baseColor: string;
  accentColor: string;
  adultLength: number;
  /** Max swim speed (world units/s) at adulthood. */
  maxSpeed: number;
  /** Growth profiles are immutable once published; new balance = new version. */
  growthProfiles: Record<number, GrowthProfile>;
  currentGrowthProfileVersion: number;
  assetVersion: string;
  /** True while the visual is a placeholder primitive, not a final model. */
  placeholderAsset: boolean;
}

export interface FishRecord {
  id: string;
  ownerId: string;
  ownerName: string;
  aquariumId: string | null;
  speciesId: string;
  variantId: string;
  name: string;
  seed: number;
  personality: Personality;
  /** Immutable server timestamp (ms since epoch). */
  bornAt: number;
  growthProfileVersion: number;
  joinedAt: number | null;
}

export interface GrowthState {
  ageSeconds: number;
  progress: number;
  phase: LifePhase;
  sizeScale: number;
  bodyRatio: number;
  pigmentation: number;
  shelterSeeking: number;
  roamRadius: number;
}
