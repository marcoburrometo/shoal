import { describe, expect, it } from "vitest";
import { createWorld, spawnFish, step, dropFood, DEFAULT_WORLD } from "./index";

const params = {
  speciesId: "neon-tetra",
  schooling: true,
  personality: { curiosity: 0.6, sociability: 0.8, shyness: 0.3, activity: 0.7 },
  maxSpeed: 1.6,
  size: 0.6,
  adultLength: 0.5,
  shelterSeeking: 0.5,
  roamRadius: 0.7,
};

function run(seconds: number) {
  const w = createWorld(DEFAULT_WORLD, 7);
  for (let i = 0; i < 12; i++) spawnFish(w, `f${i}`, 100 + i, params);
  for (let t = 0; t < seconds * 10; t++) step(w, 0.1);
  return w;
}

describe("simulation", () => {
  it("is deterministic for the same seeds", () => {
    expect(run(60).fish.map((f) => f.pos)).toEqual(run(60).fish.map((f) => f.pos));
  });

  it("uses level, forward-biased waypoints for exploratory swimming", () => {
    const w = createWorld(DEFAULT_WORLD, 11);
    const f = spawnFish(w, "explorer", 123, {
      ...params,
      schooling: false,
      personality: { curiosity: 1, sociability: 0, shyness: 0, activity: 1 },
      shelterSeeking: 0,
    });
    f.pos = { x: 0, y: 1.4, z: 0 };
    f.vel = { x: 1, y: 0, z: 0 };
    f.nextDecisionAt = 0;
    step(w, 0.1);

    expect(f.target.x).toBeGreaterThan(0);
    expect(Math.abs(f.target.y - 1.4)).toBeLessThanOrEqual(0.25);
  });

  it("keeps fish within bounds, outside obstacles and under the speed cap", () => {
    const w = createWorld(DEFAULT_WORLD, 3);
    for (let i = 0; i < 25; i++) spawnFish(w, `f${i}`, i, params);
    let prevVel = w.fish.map((f) => ({ ...f.vel }));
    for (let t = 0; t < 3000; t++) {
      step(w, 0.1);
      w.fish.forEach((f, i) => {
        const { min, max } = w.config;
        expect(f.pos.x).toBeGreaterThanOrEqual(min.x);
        expect(f.pos.x).toBeLessThanOrEqual(max.x);
        expect(f.pos.y).toBeGreaterThanOrEqual(min.y);
        expect(f.pos.y).toBeLessThanOrEqual(max.y);
        for (const o of w.config.obstacles) {
          expect(Math.hypot(f.pos.x - o.center.x, f.pos.y - o.center.y, f.pos.z - o.center.z)).toBeGreaterThanOrEqual(o.radius);
        }
        expect(Math.hypot(f.vel.x, f.vel.y, f.vel.z)).toBeLessThanOrEqual(params.maxSpeed * 1.3 + 1e-9);
        const dv = Math.hypot(f.vel.x - prevVel[i]!.x, f.vel.y - prevVel[i]!.y, f.vel.z - prevVel[i]!.z);
        expect(dv).toBeLessThanOrEqual(w.config.maxAccel * 0.1 + 0.5);
      });
      prevVel = w.fish.map((f) => ({ ...f.vel }));
    }
  });

  it("lets hungry fish eat dropped food", () => {
    const w = createWorld(DEFAULT_WORLD, 5);
    const f = spawnFish(w, "a", 1, params);
    f.hunger = 0.9;
    dropFood(w, f.pos.x, f.pos.z);
    f.nextDecisionAt = 0;
    for (let t = 0; t < 600 && w.food.length; t++) step(w, 0.1);
    expect(w.food.length).toBe(0);
  });
});
