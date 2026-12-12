import { Suspense, useEffect, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { FishRecord } from "@aq/domain";
import type { World } from "@aq/simulation-core";
import { FishModel } from "./FishModel";
import { AquariumEnvironment } from "./Environment";

export interface AquariumSceneProps {
  world: World;
  fish: FishRecord[];
  getServerNow: () => number;
  selectedId: string | null;
  followId: string | null;
  cinematic: boolean;
  reducedMotion: boolean;
  onSelect: (id: string | null) => void;
  onContextLost?: () => void;
}

function CameraRig({ world, followId, cinematic, reducedMotion }: Pick<AquariumSceneProps, "world" | "followId" | "cinematic" | "reducedMotion">) {
  const controls = useRef<any>(null);
  const { camera } = useThree();
  const target = useRef(new THREE.Vector3(0, 1.3, 0));
  useFrame((state, dt) => {
    const c = controls.current;
    if (!c) return;
    const f = followId ? world.fish.find((x) => x.id === followId) : null;
    if (f) {
      target.current.lerp(new THREE.Vector3(f.pos.x, f.pos.y, f.pos.z), 1 - Math.exp(-3 * dt));
      c.target.copy(target.current);
      const off = camera.position.clone().sub(c.target);
      const want = Math.min(Math.max(off.length(), 1.2), 2.2);
      off.setLength(want);
      camera.position.copy(c.target.clone().add(off));
    } else {
      target.current.lerp(new THREE.Vector3(0, 1.3, 0), 1 - Math.exp(-2 * dt));
      c.target.copy(target.current);
    }
    c.autoRotate = cinematic && !reducedMotion && !f;
    c.autoRotateSpeed = 0.5;
    c.update();
    void state;
  });
  return (
    <OrbitControls
      ref={controls}
      enablePan={false}
      minDistance={1.2}
      maxDistance={9}
      minPolarAngle={0.5}
      maxPolarAngle={Math.PI / 2 - 0.05}
      minAzimuthAngle={-1.2}
      maxAzimuthAngle={1.2}
    />
  );
}

export function AquariumScene(props: AquariumSceneProps) {
  const { world, fish, getServerNow, selectedId, onSelect } = props;
  const glRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const el = glRef.current;
    if (!el) return;
    const lost = (e: Event) => {
      e.preventDefault();
      props.onContextLost?.();
    };
    el.addEventListener("webglcontextlost", lost);
    return () => el.removeEventListener("webglcontextlost", lost);
  }, [props]);

  return (
    <Canvas
      camera={{ position: [0, 1.8, 6], fov: 48 }}
      dpr={[1, 1.75]}
      shadows
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        glRef.current = gl.domElement;
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
        gl.outputColorSpace = THREE.SRGBColorSpace;
      }}
      onPointerMissed={() => onSelect(null)}
    >
      <Suspense fallback={null}>
        <AquariumEnvironment foodRef={() => world.food} />
        {fish.map((r) => {
          const sim = world.fish.find((s) => s.id === r.id);
          return sim ? <FishModel key={r.id} record={r} sim={sim} getServerNow={getServerNow} selected={selectedId === r.id} onSelect={onSelect} /> : null;
        })}
      </Suspense>
      <CameraRig world={world} followId={props.followId} cinematic={props.cinematic} reducedMotion={props.reducedMotion} />
    </Canvas>
  );
}
