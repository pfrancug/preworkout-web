import type { MuscleGroupId } from '../../../shared/muscleGroups';
import type { Mesh } from 'three';

import { cssColor, heatColor, MUSCLE_MODEL_URL } from '@lib/muscleModel';
import { Bounds, OrbitControls, useBounds, useGLTF } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useMemo } from 'react';
import { Color, MeshStandardMaterial, TOUCH } from 'three';

import { MUSCLE_GROUP_SET } from '../../../shared/muscleGroups';

export interface MuscleCanvasProps {
  values: Record<string, number>;
  selected: MuscleGroupId | null;
  facing: 'front' | 'back';
  onSelect: (id: MuscleGroupId | null) => void;
}

const pointer = { x: 0, y: 0, moved: false };

const BodyModel = ({
  values,
  selected,
  onSelect,
}: Omit<MuscleCanvasProps, 'facing'>) => {
  const { scene } = useGLTF(MUSCLE_MODEL_URL, false, true);
  const primary = cssColor('--primary', '#ff6b35');
  const muted = cssColor('--muted-foreground', '#6b645c');
  const max = useMemo(() => {
    const nums = Object.values(values);

    return nums.length ? Math.max(...nums, 0) : 0;
  }, [values]);

  const cloned = useMemo(() => scene.clone(true), [scene]);

  useEffect(() => {
    cloned.traverse((obj) => {
      const mesh = obj as Mesh;
      if (!mesh.isMesh) {
        return;
      }
      const name = mesh.name;
      const isGroup = MUSCLE_GROUP_SET.has(name);
      const isSkeleton = name === 'skeleton';
      const ratio =
        isGroup && max > 0 ? Math.min(1, (values[name] ?? 0) / max) : 0;
      const color = isSkeleton
        ? cssColor('--foreground', '#e7e0d5')
        : isGroup
          ? heatColor(ratio, primary, muted)
          : heatColor(0, primary, muted);
      const material = new MeshStandardMaterial({
        color: new Color(color),
        roughness: isSkeleton ? 0.85 : 0.5,
        metalness: 0,
        emissive: new Color(selected === name ? primary : '#000000'),
        emissiveIntensity: selected === name ? 0.35 : 0,
        transparent: isSkeleton,
        opacity: isSkeleton ? 0.55 : 1,
      });
      mesh.material = material;
      if (!isGroup) {
        mesh.raycast = () => {};
      }
    });
  }, [cloned, values, selected, max, primary, muted]);

  const onPointerDown = (event: { clientX: number; clientY: number }) => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.moved = false;
  };
  const onPointerMove = (event: { clientX: number; clientY: number }) => {
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (dx * dx + dy * dy > 25) {
      pointer.moved = true;
    }
  };
  const onPointerUp = (event: {
    stopPropagation: () => void;
    object: { name?: string };
  }) => {
    if (pointer.moved) {
      return;
    }
    event.stopPropagation();
    const name = event.object.name;
    if (name && MUSCLE_GROUP_SET.has(name)) {
      onSelect(name as MuscleGroupId);
    }
  };

  return (
    <primitive
      object={cloned}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    />
  );
};

const CameraRig = ({ facing }: { facing: 'front' | 'back' }) => {
  const { camera } = useThree();
  const bounds = useBounds();

  useEffect(() => {
    const z = facing === 'front' ? 2.6 : -2.6;
    camera.position.set(0, 1.15, z);
    camera.lookAt(0, 0.95, 0);
    camera.updateProjectionMatrix();
    bounds.refresh().clip().fit();
  }, [facing, camera, bounds]);

  return null;
};

useGLTF.preload(MUSCLE_MODEL_URL, false, true);

/** Interactive ecorche: orbit, tap a group, front/back camera. */
export const MuscleCanvas = ({
  values,
  selected,
  facing,
  onSelect,
}: MuscleCanvasProps) => {
  const clear = useCallback(() => onSelect(null), [onSelect]);

  return (
    <Canvas
      camera={{ position: [0, 1.15, 2.6], fov: 35, near: 0.1, far: 20 }}
      className={'h-full w-full touch-none'}
      dpr={[1, 1.5]}
      frameloop={'demand'}
      onPointerMissed={clear}
      gl={{
        alpha: true,
        antialias: false,
        powerPreference: 'high-performance',
      }}
    >
      <ambientLight intensity={0.7} />
      <hemisphereLight args={['#fff4e8', '#2a221c', 0.7]} />
      <directionalLight intensity={1.05} position={[2.2, 3.4, 2.8]} />
      <directionalLight intensity={0.35} position={[-2, 1.2, -2.4]} />
      <Bounds clip fit observe margin={1.15}>
        <group position={[0, 0, 0]}>
          <BodyModel onSelect={onSelect} selected={selected} values={values} />
        </group>
        <CameraRig facing={facing} />
      </Bounds>
      <OrbitControls
        enableDamping
        makeDefault
        dampingFactor={0.12}
        enablePan={false}
        maxDistance={4.5}
        maxPolarAngle={Math.PI * 0.92}
        minDistance={1.1}
        minPolarAngle={0.15}
        rotateSpeed={0.85}
        touches={{ ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN }}
        zoomSpeed={0.7}
      />
    </Canvas>
  );
};

export default MuscleCanvas;
