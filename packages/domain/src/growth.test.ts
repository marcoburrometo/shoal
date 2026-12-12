import { describe, expect, it } from "vitest";
import { computeGrowth, phaseTransitionTimes, getSpecies, reserveSlots, confirmReservation, freeSlots } from "./index";

const profile = getSpecies("neon-tetra").growthProfiles[1]!;
const born = Date.UTC(2026, 0, 1);
const at = (s: number) => born + s * 1000;

describe("computeGrowth", () => {
  it("starts as fry at birth and clamps negative age", () => {
    expect(computeGrowth(profile, born, born).phase).toBe("fry");
    expect(computeGrowth(profile, born, born - 5000).ageSeconds).toBe(0);
  });

  it("switches phase exactly on thresholds", () => {
    const t = phaseTransitionTimes(profile, born);
    expect(computeGrowth(profile, born, t.juvenile - 1).phase).toBe("fry");
    expect(computeGrowth(profile, born, t.juvenile).phase).toBe("juvenile");
    expect(computeGrowth(profile, born, t.adult - 1).phase).toBe("juvenile");
    expect(computeGrowth(profile, born, t.adult).phase).toBe("adult");
  });

  it("stops at adult size while age keeps increasing (90 days offline)", () => {
    const g = computeGrowth(profile, born, at(90 * 86400));
    expect(g.progress).toBe(1);
    expect(g.sizeScale).toBe(1);
    expect(g.ageSeconds).toBe(90 * 86400);
  });

  it("is monotone and never regresses", () => {
    let prev = computeGrowth(profile, born, born);
    for (let s = 0; s <= profile.maturitySeconds; s += profile.maturitySeconds / 200) {
      const g = computeGrowth(profile, born, at(s));
      expect(g.sizeScale).toBeGreaterThanOrEqual(prev.sizeScale);
      expect(g.pigmentation).toBeGreaterThanOrEqual(prev.pigmentation);
      prev = g;
    }
  });

  it("is a pure function of bornAt and server time", () => {
    expect(computeGrowth(profile, born, at(5000))).toEqual(computeGrowth(profile, born, at(5000)));
  });
});

describe("capacity", () => {
  it("refuses a second purchase of the last slot", () => {
    const c = { capacity: 25, occupiedSlots: 20, reservedSlots: 4 };
    const r = reserveSlots(c, 1);
    expect(freeSlots(r)).toBe(0);
    expect(() => reserveSlots(r, 1)).toThrow();
    expect(confirmReservation(r, 1).occupiedSlots).toBe(21);
  });
});
