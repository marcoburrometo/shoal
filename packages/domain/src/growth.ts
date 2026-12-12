import type { GrowthProfile, GrowthState, LifePhase } from "./types";

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Pure, authoritative growth. Depends only on the immutable birth timestamp,
 * the server clock passed in and the versioned profile. Never frame deltas.
 */
export function computeGrowth(profile: GrowthProfile, bornAtMs: number, serverNowMs: number): GrowthState {
  const ageSeconds = Math.max(0, (serverNowMs - bornAtMs) / 1000);
  const progress = clamp01(ageSeconds / profile.maturitySeconds);
  const t = Math.pow(progress, profile.sizeCurve);
  return {
    ageSeconds,
    progress,
    phase: phaseAt(profile, progress),
    sizeScale: lerp(profile.frySize, 1, t),
    bodyRatio: lerp(profile.fryBodyRatio, 1, t),
    pigmentation: lerp(profile.fryPigmentation, 1, t),
    shelterSeeking: lerp(profile.fryShelterSeeking, 0.2, progress),
    roamRadius: lerp(profile.fryRoamRadius, 1, progress),
  };
}

export function phaseAt(profile: GrowthProfile, progress: number): LifePhase {
  if (progress >= 1) return "adult";
  if (progress >= profile.juvenileAt) return "juvenile";
  return "fry";
}

/** Instants (ms) at which each phase begins; stable idempotency key: `${fishId}:${phase}`. */
export function phaseTransitionTimes(profile: GrowthProfile, bornAtMs: number): Record<LifePhase, number> {
  return {
    fry: bornAtMs,
    juvenile: bornAtMs + profile.juvenileAt * profile.maturitySeconds * 1000,
    adult: bornAtMs + profile.maturitySeconds * 1000,
  };
}

export const PHASE_LABEL_IT: Record<LifePhase, string> = {
  fry: "Avannotto",
  juvenile: "Giovane",
  adult: "Adulto",
};
