import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { computeGrowth, getSpecies, type FishRecord } from "@aq/domain";
import type { SimFish } from "@aq/simulation-core";

interface Props {
  record: FishRecord;
  sim: SimFish;
  getServerNow: () => number;
  selected: boolean;
  onSelect: (id: string) => void;
}

/**
 * PLACEHOLDER visual: primitives, not final art. Size, proportions and
 * pigmentation are driven by the authoritative growth state every frame.
 */
export function FishModel({ record, sim, getServerNow, selected, onSelect }: Props) {
  const group = useRef<THREE.Group>(null!);
  const tail = useRef<THREE.Mesh>(null!);
  const body = useRef<THREE.Mesh>(null!);
  const hit = useRef<THREE.Mesh>(null!);
  const species = getSpecies(record.speciesId);
  const profile = species.growthProfiles[record.growthProfileVersion]!;
  const base = useMemo(() => new THREE.Color(species.baseColor), [species]);
  const accent = useMemo(() => new THREE.Color(species.accentColor), [species]);
  const fryTint = useMemo(() => new THREE.Color("#b9c4c9"), []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.1 }), []);
  const accentMat = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.5 }), []);
  const dir = useMemo(() => new THREE.Vector3(1, 0, 0), []);
  const tmpQ = useMemo(() => new THREE.Quaternion(), []);
  const phase = useMemo(() => (record.seed % 1000) / 100, [record.seed]);

  useFrame((state) => {
    const g = computeGrowth(profile, record.bornAt, getServerNow());
    const L = species.adultLength * g.sizeScale;
    group.current.position.set(sim.pos.x, sim.pos.y, sim.pos.z);

    const speed = Math.hypot(sim.vel.x, sim.vel.y, sim.vel.z);
    if (speed > 0.02) {
      dir.set(sim.vel.x, sim.vel.y * 0.35, sim.vel.z).normalize();
      tmpQ.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
      group.current.quaternion.slerp(tmpQ, 0.12);
    }
    body.current.scale.set(L * g.bodyRatio, L * 0.32, L * 0.16);
    tail.current.position.x = -L * g.bodyRatio * 0.5;
    tail.current.scale.set(L * 0.28, L * 0.34, L * 0.04);
    tail.current.rotation.y = Math.sin(state.clock.elapsedTime * (4 + speed * 6) + phase) * (0.3 + speed * 0.2);
    hit.current.scale.setScalar(Math.max(0.45, L * 0.9));

    mat.color.copy(fryTint).lerp(base, g.pigmentation);
    accentMat.color.copy(fryTint).lerp(accent, g.pigmentation);
    mat.emissive.set(selected ? "#ffffff" : "#000000").multiplyScalar(selected ? 0.25 : 0);
  });

  return (
    <group ref={group}>
      <mesh ref={body} material={mat}>
        <sphereGeometry args={[1, 16, 12]} />
      </mesh>
      <mesh ref={tail} material={accentMat}>
        <coneGeometry args={[1, 1.4, 4]} />
      </mesh>
      <mesh
        ref={hit}
        visible={false}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(record.id);
        }}
      >
        <sphereGeometry args={[1, 8, 6]} />
      </mesh>
    </group>
  );
}
