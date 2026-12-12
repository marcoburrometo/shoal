import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { DEFAULT_WORLD, type Food } from "@aq/simulation-core";

function Plant({ x, z, h, phase }: { x: number; z: number; h: number; phase: number }) {
  const ref = useRef<THREE.Group>(null!);
  useFrame((s) => {
    ref.current.rotation.z = Math.sin(s.clock.elapsedTime * 0.8 + phase) * 0.12;
    ref.current.rotation.x = Math.cos(s.clock.elapsedTime * 0.6 + phase) * 0.08;
  });
  return (
    <group ref={ref} position={[x, 0, z]}>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[(i - 1) * 0.08, h / 2, 0]} rotation={[0, 0, (i - 1) * 0.12]}>
          <coneGeometry args={[0.07, h * (0.8 + i * 0.1), 5]} />
          <meshStandardMaterial color="#2f8f4e" roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
}

function Bubbles({ count = 40 }: { count?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const seeds = useMemo(() => Array.from({ length: count }, (_, i) => ({ x: -1.5 + ((i * 37) % 100) / 100, o: (i * 0.173) % 1, s: 0.02 + ((i * 13) % 5) * 0.006 })), [count]);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useFrame((s) => {
    seeds.forEach((b, i) => {
      const t = (s.clock.elapsedTime * 0.25 + b.o) % 1;
      dummy.position.set(b.x + Math.sin(t * 12 + i) * 0.05, 0.3 + t * 2.6, -1.5 + Math.cos(i) * 0.1);
      dummy.scale.setScalar(b.s);
      dummy.updateMatrix();
      ref.current.setMatrixAt(i, dummy.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]}>
      <sphereGeometry args={[1, 8, 8]} />
      <meshStandardMaterial color="#cfefff" transparent opacity={0.55} roughness={0.1} />
    </instancedMesh>
  );
}

export function AquariumEnvironment({ foodRef }: { foodRef: () => Food[] }) {
  const { min, max, obstacles } = DEFAULT_WORLD;
  const light = useRef<THREE.SpotLight>(null!);
  const foodMesh = useRef<THREE.InstancedMesh>(null!);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useFrame((s) => {
    const t = s.clock.elapsedTime;
    if (light.current) light.current.intensity = 90 + Math.sin(t * 1.3) * 12 + Math.sin(t * 2.7) * 6;
    const food = foodRef();
    const n = Math.min(food.length, 64);
    for (let i = 0; i < n; i++) {
      dummy.position.set(food[i]!.pos.x, food[i]!.pos.y, food[i]!.pos.z);
      dummy.scale.setScalar(0.05);
      dummy.updateMatrix();
      foodMesh.current.setMatrixAt(i, dummy.matrix);
    }
    foodMesh.current.count = n;
    foodMesh.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <color attach="background" args={["#06222e"]} />
      <fog attach="fog" args={["#0a3a4a", 4, 14]} />
      <ambientLight intensity={0.5} color="#7fc7d9" />
      <spotLight ref={light} position={[0, 6, 1]} angle={0.9} penumbra={0.8} color="#d6f6ff" intensity={100} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[max.x - min.x + 2, max.z - min.z + 2]} />
        <meshStandardMaterial color="#c9b58a" roughness={1} />
      </mesh>
      {obstacles.map((o, i) => (
        <mesh key={i} position={[o.center.x, o.center.y * 0.7, o.center.z]} scale={[1, 0.8, 1]}>
          <icosahedronGeometry args={[o.radius, 1]} />
          <meshStandardMaterial color="#6b7076" roughness={0.95} flatShading />
        </mesh>
      ))}
      <Plant x={-3.2} z={1.4} h={1.6} phase={0} />
      <Plant x={3.4} z={-1.2} h={1.9} phase={1.5} />
      <Plant x={2.2} z={1.6} h={1.2} phase={3} />
      <Plant x={-1.4} z={-1.8} h={1.4} phase={4.2} />
      <Plant x={1.2} z={1.9} h={0.9} phase={2.2} />
      <Bubbles />
      <instancedMesh ref={foodMesh} args={[undefined, undefined, 64]}>
        <sphereGeometry args={[1, 6, 6]} />
        <meshStandardMaterial color="#e5a53a" />
      </instancedMesh>
    </>
  );
}
