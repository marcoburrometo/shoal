import type { FishActivity } from "@aq/domain";
import { createRng } from "./rng";
import { clamp } from "./world";
import type { SimFish, Vec3, World } from "./types";

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const len = (a: Vec3) => Math.hypot(a.x, a.y, a.z);
const scale = (a: Vec3, s: number): Vec3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const norm = (a: Vec3): Vec3 => {
  const l = len(a);
  return l < 1e-6 ? { x: 0, y: 0, z: 0 } : scale(a, 1 / l);
};

function rngFor(world: World, fish: SimFish) {
  // Decisions are a pure function of (fish seed, tick), independent of fish order.
  return createRng((fish.seed ^ Math.imul(world.tick + 1, 0x9e3779b1)) >>> 0);
}

function decide(world: World, fish: SimFish): void {
  const rnd = rngFor(world, fish);
  const p = fish.params;
  const pers = p.personality;
  const nearestFood = nearest(world.food.map((f) => f.pos), fish.pos);

  const scores: Record<FishActivity, number> = {
    explore: 0.4 + pers.curiosity * 0.5 + rnd() * 0.15,
    school: p.schooling ? 0.5 + pers.sociability * 0.6 : -1,
    seekFood: nearestFood && fish.hunger > 0.15 ? 0.6 + fish.hunger : -1,
    eat: -1,
    rest: (1 - fish.energy) * 0.9 + p.shelterSeeking * (0.3 + pers.shyness * 0.6) - pers.activity * 0.3,
    avoid: -1,
  };
  if (fish.hunger > 0.15 && nearestFood) scores.seekFood += 0.2;

  for (const other of world.fish) {
    if (other === fish) continue;
    if (other.params.size * other.params.adultLength > fish.params.size * fish.params.adultLength * 2 && len(sub(other.pos, fish.pos)) < 1) {
      scores.avoid = 0.8 + pers.shyness;
    }
  }

  let best: FishActivity = "explore";
  let bestScore = -Infinity;
  for (const k of Object.keys(scores) as FishActivity[]) {
    if (scores[k] > bestScore) {
      best = k;
      bestScore = scores[k];
    }
  }
  fish.activity = best;
  fish.nextDecisionAt = world.time + 4 + rnd() * 3;

  if (best === "explore") {
    const { min, max } = world.config;
    const r = clamp(p.roamRadius, 0.2, 1);
    const horizontalSpeed = Math.hypot(fish.vel.x, fish.vel.z);
    const heading = horizontalSpeed > 0.08
      ? Math.atan2(fish.vel.z, fish.vel.x)
      : rnd() * Math.PI * 2;
    const headingWithTurn = heading + (rnd() - 0.5) * 1.1;
    const distance = 1.1 + rnd() * (1.4 + r * 1.2);
    fish.target = {
      x: clamp(fish.pos.x + Math.cos(headingWithTurn) * distance, min.x + 0.3, max.x - 0.3),
      y: clamp(fish.pos.y + (rnd() - 0.5) * 0.5, min.y + 0.3, max.y - 0.3),
      z: clamp(fish.pos.z + Math.sin(headingWithTurn) * distance, min.z + 0.3, max.z - 0.3),
    };
  }
}

function nearest(points: Vec3[], from: Vec3): Vec3 | null {
  let best: Vec3 | null = null;
  let bd = Infinity;
  for (const p of points) {
    const d = len(sub(p, from));
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

function desiredVelocity(world: World, fish: SimFish): Vec3 {
  const p = fish.params;
  const speedCap = p.maxSpeed * (0.5 + 0.5 * p.size) * (0.6 + 0.4 * p.personality.activity);
  let dir: Vec3 = { x: 0, y: 0, z: 0 };
  let speed = speedCap * 0.6;

  switch (fish.activity) {
    case "explore":
      dir = norm(sub(fish.target, fish.pos));
      break;
    case "rest": {
      const toShelter = sub(world.config.shelter, fish.pos);
      dir = norm(toShelter);
      speed = len(toShelter) < 0.4 ? 0.05 : speedCap * 0.5;
      break;
    }
    case "seekFood": {
      const f = nearest(world.food.map((x) => x.pos), fish.pos);
      if (f) dir = norm(sub(f, fish.pos));
      speed = speedCap * 1.1;
      break;
    }
    case "avoid": {
      let away: Vec3 = { x: 0, y: 0, z: 0 };
      for (const o of world.fish) {
        if (o !== fish && len(sub(o.pos, fish.pos)) < 1.2) away = add(away, norm(sub(fish.pos, o.pos)));
      }
      dir = norm(away);
      speed = speedCap * 1.2;
      break;
    }
    case "school":
    case "eat": {
      let coh: Vec3 = { x: 0, y: 0, z: 0 };
      let ali: Vec3 = { x: 0, y: 0, z: 0 };
      let sep: Vec3 = { x: 0, y: 0, z: 0 };
      let n = 0;
      for (const o of world.fish) {
        if (o === fish || o.params.speciesId !== p.speciesId) continue;
        const d = sub(o.pos, fish.pos);
        const dist = len(d);
        if (dist > 2.5) continue;
        n++;
        coh = add(coh, o.pos);
        ali = add(ali, o.vel);
        if (dist < 0.5) sep = add(sep, scale(norm(scale(d, -1)), (0.5 - dist) * 3));
      }
      if (n > 0) {
        coh = sub(scale(coh, 1 / n), fish.pos);
        dir = norm(add(add(scale(norm(coh), 1), scale(norm(ali), 0.8)), scale(sep, 1.5)));
      } else {
        dir = norm(sub(fish.target, fish.pos));
      }
      break;
    }
  }
  return scale(dir, speed);
}

function applyObstacles(world: World, fish: SimFish): void {
  const r = fish.params.size * fish.params.adultLength * 0.5;
  for (const o of world.config.obstacles) {
    const d = sub(fish.pos, o.center);
    const dist = len(d);
    const min = o.radius + r;
    if (dist < min * 1.6) {
      const push = scale(norm(d), (min * 1.6 - dist) * 2);
      fish.vel = add(fish.vel, scale(push, 1 / 10));
    }
    if (dist < min) fish.pos = add(o.center, scale(norm(d), min));
  }
}

export function step(world: World, dt: number): void {
  const { min, max, maxAccel } = world.config;
  world.time += dt;
  world.tick += 1;

  for (const fish of world.fish) {
    if (world.time >= fish.nextDecisionAt) decide(world, fish);
    fish.energy = clamp(fish.energy + (fish.activity === "rest" ? 0.02 : -0.004) * dt, 0, 1);
    fish.hunger = clamp(fish.hunger + 0.004 * dt, 0, 1);

    const desired = desiredVelocity(world, fish);
    const dv = sub(desired, fish.vel);
    const l = len(dv);
    const limit = maxAccel * dt;
    fish.vel = add(fish.vel, l > limit ? scale(dv, limit / l) : dv);

    applyObstacles(world, fish);

    // soft boundary steer, then hard clamp
    const m = 0.4;
    if (fish.pos.x < min.x + m) fish.vel.x += 2 * dt;
    if (fish.pos.x > max.x - m) fish.vel.x -= 2 * dt;
    if (fish.pos.y < min.y + m) fish.vel.y += 2 * dt;
    if (fish.pos.y > max.y - m) fish.vel.y -= 2 * dt;
    if (fish.pos.z < min.z + m) fish.vel.z += 2 * dt;
    if (fish.pos.z > max.z - m) fish.vel.z -= 2 * dt;

    const cap = fish.params.maxSpeed * 1.3;
    const sp = len(fish.vel);
    if (sp > cap) fish.vel = scale(fish.vel, cap / sp);

    fish.pos = add(fish.pos, scale(fish.vel, dt));
    fish.pos.x = clamp(fish.pos.x, min.x, max.x);
    fish.pos.y = clamp(fish.pos.y, min.y, max.y);
    fish.pos.z = clamp(fish.pos.z, min.z, max.z);

    // eating
    if (fish.activity === "seekFood") {
      const idx = world.food.findIndex((f) => len(sub(f.pos, fish.pos)) < 0.25);
      if (idx >= 0) {
        world.food.splice(idx, 1);
        fish.hunger = Math.max(0, fish.hunger - 0.5);
        fish.activity = "eat";
        fish.nextDecisionAt = world.time + 0.8;
      }
    }
  }

  // food sinks slowly and rests on the floor
  for (const f of world.food) f.pos.y = Math.max(world.config.min.y, f.pos.y - 0.25 * dt);
}
