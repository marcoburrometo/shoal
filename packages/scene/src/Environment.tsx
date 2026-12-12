import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { DEFAULT_WORLD, type Food } from "@aq/simulation-core";

function PlantPatches() {
  const { scene } = useGLTF("/models/environment/weed_plant_02/weed_plant_02_2k.gltf");
  const patches = useMemo(
    () => Array.from({ length: 5 }, () => scene.clone(true)),
    [scene],
  );
  const placements: [number, number, number][] = [
    [-3.15, 1.4, 0.1],
    [3.15, -1.35, 2.4],
    [2.4, 1.55, -0.5],
    [-1.6, -1.85, 1.2],
    [0.9, 1.9, -1.1],
  ];
  return patches.map((patch, i) => (
    <primitive
      key={i}
      object={patch}
      position={[placements[i]![0], 0, placements[i]![1]]}
      rotation={[0, placements[i]![2], 0]}
      scale={1.4}
    />
  ));
}

function RockCluster() {
  const { scene } = useGLTF("/models/environment/rock_moss_set_01/rock_moss_set_01_2k.gltf");
  const rocks = useMemo(() => {
    const layout = [
      { name: "rock_moss_set_01_rock01", rotation: -0.3 },
      { name: "rock_moss_set_01_rock04", rotation: 0.5 },
      { name: "rock_moss_set_01_rock02", rotation: -0.6 },
      { name: "rock_moss_set_01_rock05", rotation: 0.2 },
      { name: "rock_moss_set_01_rock03", rotation: -0.4 },
      { name: "rock_moss_set_01_rock06", rotation: 0.7 },
    ];
    scene.updateMatrixWorld(true);
    return layout.map(({ name, rotation }, i) => {
      const source = scene.getObjectByName(name);
      const obstacle = DEFAULT_WORLD.obstacles[i];
      if (!source || !obstacle) throw new Error(`Missing aquarium rock placement: ${name}`);
      const object = source.clone(true);
      object.position.set(0, 0, 0);
      object.rotation.set(0, rotation, 0);
      object.scale.setScalar(1);
      object.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(object);
      const size = bounds.getSize(new THREE.Vector3());
      const scale = (obstacle.radius * 2) / Math.max(size.x, size.z);
      object.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      return {
        object,
        position: new THREE.Vector3(obstacle.center.x, -bounds.min.y * scale, obstacle.center.z),
        scale,
      };
    });
  }, [scene]);
  return rocks.map((rock, i) => (
    <primitive key={i} object={rock.object} position={rock.position} scale={rock.scale} />
  ));
}

export function AquariumEnvironment({ foodRef }: { foodRef: () => Food[] }) {
  const { min, max } = DEFAULT_WORLD;
  const light = useRef<THREE.SpotLight>(null!);
  const foodMesh = useRef<THREE.InstancedMesh>(null!);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const sandTexture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#a99469";
    ctx.fillRect(0, 0, 512, 512);
    const seed = (x: number, y: number) => ((x * 374761393 + y * 668265263) ^ (x * y * 1447)) >>> 0;
    for (let y = 0; y < 512; y += 4) {
      for (let x = 0; x < 512; x += 4) {
        const n = seed(x, y) % 100;
        ctx.fillStyle = n > 72 ? "rgba(94,73,49,.18)" : n < 10 ? "rgba(255,248,202,.32)" : "rgba(139,124,91,.12)";
        ctx.fillRect(x, y, 2 + (n % 3), 1 + (n % 2));
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(4, 4);
    texture.anisotropy = 8;
    return texture;
  }, []);
  useFrame((s) => {
    const t = s.clock.elapsedTime;
    if (light.current) light.current.intensity = 34 + Math.sin(t * 1.3) * 4 + Math.sin(t * 2.7) * 2;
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
      <hemisphereLight args={["#b8e9ef", "#31564f", 0.9]} />
      <ambientLight intensity={0.5} color="#8fc8d1" />
      <directionalLight position={[3, 7, 4]} intensity={1.2} color="#e5f7f5" castShadow shadow-mapSize-width={1024} shadow-mapSize-height={1024} />
      <spotLight ref={light} position={[0, 6, 1]} angle={0.9} penumbra={0.8} color="#d6f6ff" intensity={34} castShadow />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[max.x - min.x + 2, max.z - min.z + 2]} />
        <meshStandardMaterial map={sandTexture} roughness={0.92} metalness={0.02} />
      </mesh>
      <RockCluster />
      <PlantPatches />
      <instancedMesh ref={foodMesh} args={[undefined, undefined, 64]}>
        <sphereGeometry args={[1, 6, 6]} />
        <meshStandardMaterial color="#e5a53a" />
      </instancedMesh>
    </>
  );
}
