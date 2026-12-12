import { createRng } from "./rng";
import type { Food, FishParams, SimFish, Vec3, World, WorldConfig } from "./types";

export const DEFAULT_WORLD: WorldConfig = {
  min: { x: -4, y: 0.35, z: -2.2 },
  max: { x: 4, y: 2.8, z: 2.2 },
  obstacles: [
    { center: { x: -3.2, y: 0.2, z: -1.55 }, radius: 0.38 },
    { center: { x: -2.55, y: 0.2, z: -0.95 }, radius: 0.34 },
    { center: { x: -1.9, y: 0.2, z: -1.65 }, radius: 0.38 },
    { center: { x: 1.95, y: 0.2, z: -1.6 }, radius: 0.36 },
    { center: { x: 2.65, y: 0.2, z: -0.95 }, radius: 0.34 },
    { center: { x: 3.3, y: 0.2, z: -1.65 }, radius: 0.38 },
  ],
  shelter: { x: 0.2, y: 0.55, z: -0.9 },
  maxAccel: 0.7,
};

export function createWorld(config: WorldConfig = DEFAULT_WORLD, seed = 1): World {
  return { config, time: 0, tick: 0, fish: [], food: [], nextFoodId: 1, rngState: seed >>> 0 };
}

/** Initial placement derives only from the fish seed so restores are reproducible. */
export function spawnFish(world: World, id: string, seed: number, params: FishParams): SimFish {
  const r = createRng(seed);
  const { min, max } = world.config;
  const pos: Vec3 = {
    x: min.x + r() * (max.x - min.x),
    y: min.y + 0.3 + r() * (max.y - min.y - 0.6),
    z: min.z + r() * (max.z - min.z),
  };
  const a = r() * Math.PI * 2;
  const fish: SimFish = {
    id,
    seed,
    pos,
    vel: { x: Math.cos(a) * 0.3, y: 0, z: Math.sin(a) * 0.3 },
    activity: "explore",
    target: { ...pos },
    energy: 0.5 + r() * 0.5,
    hunger: r() * 0.4,
    nextDecisionAt: r(),
    params,
  };
  world.fish.push(fish);
  return fish;
}

export function dropFood(world: World, x: number, z: number): Food {
  const food: Food = {
    id: world.nextFoodId++,
    pos: { x: clamp(x, world.config.min.x, world.config.max.x), y: world.config.max.y, z: clamp(z, world.config.min.z, world.config.max.z) },
  };
  world.food.push(food);
  return food;
}

export const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
