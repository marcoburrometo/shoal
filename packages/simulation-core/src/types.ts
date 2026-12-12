import type { FishActivity, Personality } from "@aq/domain";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Obstacle {
  center: Vec3;
  radius: number;
}

export interface WorldConfig {
  min: Vec3;
  max: Vec3;
  obstacles: Obstacle[];
  /** Hiding place used by resting / shy fish. */
  shelter: Vec3;
  maxAccel: number;
}

export interface FishParams {
  speciesId: string;
  schooling: boolean;
  personality: Personality;
  maxSpeed: number;
  /** Body scale from the growth state; drives collision radius and speed. */
  size: number;
  adultLength: number;
  shelterSeeking: number;
  roamRadius: number;
}

export interface SimFish {
  id: string;
  seed: number;
  pos: Vec3;
  vel: Vec3;
  activity: FishActivity;
  target: Vec3;
  energy: number;
  hunger: number;
  nextDecisionAt: number;
  params: FishParams;
}

export interface Food {
  id: number;
  pos: Vec3;
}

export interface World {
  config: WorldConfig;
  time: number;
  tick: number;
  fish: SimFish[];
  food: Food[];
  nextFoodId: number;
  rngState: number;
}
