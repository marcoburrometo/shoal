import { useEffect, useMemo, useRef } from "react";
import { useAnimations, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";
import { computeGrowth, getSpecies, type FishRecord } from "@aq/domain";
import type { SimFish } from "@aq/simulation-core";

interface Props {
  record: FishRecord;
  sim: SimFish;
  getServerNow: () => number;
  selected: boolean;
  onSelect: (id: string) => void;
}

const MODEL_BY_SPECIES: Record<string, { src: string; lengthAxis: "x" | "y" | "z"; rotateZ: number }> = {
  "neon-tetra": { src: "/models/paracheirodon_innesi___tetra_neon.glb", lengthAxis: "y", rotateZ: -Math.PI / 2 },
  angelfish: { src: "/models/freshwater_angelfish.glb", lengthAxis: "x", rotateZ: 0 },
  discus: { src: "/models/discus_symphysodon.glb", lengthAxis: "y", rotateZ: -Math.PI / 2 },
};

export function FishModel({ record, sim, getServerNow, selected, onSelect }: Props) {
  const group = useRef<THREE.Group>(null!);
  const animatedRoot = useRef<THREE.Group>(null!);
  const { scene, animations } = useGLTF(MODEL_BY_SPECIES[record.speciesId]!.src);
  const fishObject = useMemo(() => {
    const clone = cloneSkeleton(scene);
    clone.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.castShadow = true;
      child.receiveShadow = true;
      if (child instanceof THREE.SkinnedMesh) child.frustumCulled = false;
      child.material = Array.isArray(child.material)
        ? child.material.map((material) => material.clone())
        : child.material.clone();
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) {
        if (material instanceof THREE.MeshStandardMaterial) material.envMapIntensity = 0.8;
      }
    });
    const bounds = new THREE.Box3().setFromObject(clone);
    clone.position.sub(bounds.getCenter(new THREE.Vector3()));
    return clone;
  }, [scene]);
  const assetBounds = useMemo(() => {
    scene.updateMatrixWorld(true);
    return new THREE.Box3().setFromObject(scene);
  }, [scene]);
  const modelSettings = MODEL_BY_SPECIES[record.speciesId]!;
  const species = getSpecies(record.speciesId);
  const profile = species.growthProfiles[record.growthProfileVersion]!;
  const assetSize = useMemo(() => assetBounds.getSize(new THREE.Vector3()), [assetBounds]);
  const lengthInModelUnits = assetSize[modelSettings.lengthAxis];
  if (lengthInModelUnits <= 0) throw new Error(`Invalid model dimensions for ${record.speciesId}`);
  const phase = useMemo(() => (record.seed % 1000) / 100, [record.seed]);
  const swimRate = record.speciesId === "angelfish" ? 0.72 : 0.82;
  const { actions } = useAnimations(animations, animatedRoot);

  useEffect(() => {
    const actionEntry = Object.entries(actions).find(([name]) => {
      const normalized = name.toLowerCase();
      return normalized.includes("swim") && !normalized.includes("hover") && !normalized.includes("fullspeed");
    });
    const action = actionEntry?.[1] ?? Object.values(actions).find((candidate) => candidate !== null);
    if (!action) return;
    action.reset().setLoop(THREE.LoopRepeat, Infinity).fadeIn(0.35);
    action.timeScale = swimRate;
    action.play();
    return () => {
      action.fadeOut(0.2);
    };
  }, [actions, swimRate]);

  const direction = useMemo(() => new THREE.Vector3(1, 0, 0), []);
  const forward = useMemo(() => new THREE.Vector3(1, 0, 0), []);
  const currentForward = useMemo(() => new THREE.Vector3(), []);
  const targetPosition = useMemo(() => new THREE.Vector3(), []);
  const targetRotation = useMemo(() => new THREE.Quaternion(), []);
  const hasPosition = useRef(false);

  useFrame((state, delta) => {
    const growth = computeGrowth(profile, record.bornAt, getServerNow());
    const fishLength = species.adultLength * growth.sizeScale;
    targetPosition.set(sim.pos.x, sim.pos.y, sim.pos.z);
    if (!hasPosition.current) {
      group.current.position.copy(targetPosition);
      hasPosition.current = true;
    } else {
      group.current.position.lerp(targetPosition, 1 - Math.exp(-11 * delta));
    }

    const speed = Math.hypot(sim.vel.x, sim.vel.y, sim.vel.z);
    if (speed > 0.015) {
      direction.set(sim.vel.x, sim.vel.y * 0.4, sim.vel.z).normalize();
      currentForward.copy(forward).applyQuaternion(group.current.quaternion);
      const turn = currentForward.x * direction.z - currentForward.z * direction.x;
      targetRotation.setFromUnitVectors(forward, direction);
      group.current.quaternion.slerp(targetRotation, 1 - Math.exp(-3.2 * delta));
      animatedRoot.current.rotation.x = THREE.MathUtils.damp(
        animatedRoot.current.rotation.x,
        THREE.MathUtils.clamp(turn * 0.22, -0.16, 0.16),
        3.5,
        delta,
      );
    } else {
      animatedRoot.current.rotation.x = THREE.MathUtils.damp(animatedRoot.current.rotation.x, 0, 3.5, delta);
    }

    const scale = fishLength / lengthInModelUnits;
    animatedRoot.current.scale.setScalar(scale);
    animatedRoot.current.rotation.y = animations.length
      ? 0
      : Math.sin(state.clock.elapsedTime * 1.15 + phase) * 0.018;
    animatedRoot.current.rotation.z = Math.sin(state.clock.elapsedTime * 0.8 + phase) * 0.008;
  });

  return (
    <group
      ref={group}
      onClick={(event) => {
        event.stopPropagation();
        onSelect(record.id);
      }}
    >
      <group ref={animatedRoot} rotation={[0, 0, modelSettings.rotateZ]}>
        <primitive object={fishObject} />
      </group>
    </group>
  );
}
