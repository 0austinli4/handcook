import React, { useRef, useMemo } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

// ── Image → Particle conversion ────────────────────────────────────────────

export interface VoxelData {
  positions: Float32Array;  // [x,y,z, x,y,z, ...]
  colors: Float32Array;     // [r,g,b, r,g,b, ...]
  count: number;
  gridW: number;
  gridH: number;
}

/**
 * Sample an image into a dense particle grid.
 * Each pixel becomes a tiny point with Z-depth from brightness.
 */
export function imageToVoxels(
  img: HTMLImageElement,
  resolution = 300,
): VoxelData {
  const canvas = document.createElement('canvas');
  const aspect = img.width / img.height;
  const gridW = resolution;
  const gridH = Math.round(resolution / aspect);
  canvas.width = gridW;
  canvas.height = gridH;

  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, gridW, gridH);
  const imageData = ctx.getImageData(0, 0, gridW, gridH);
  const pixels = imageData.data;

  const posArr: number[] = [];
  const colArr: number[] = [];

  for (let y = 0; y < gridH; y++) {
    for (let x = 0; x < gridW; x++) {
      const i = (y * gridW + x) * 4;
      const r = pixels[i] / 255;
      const g = pixels[i + 1] / 255;
      const b = pixels[i + 2] / 255;
      const a = pixels[i + 3] / 255;

      if (a < 0.2) continue;

      const brightness = r * 0.299 + g * 0.587 + b * 0.114;

      // Subtle depth: darker pixels forward, lighter ones back
      const z = (1 - brightness) * 2.5;

      posArr.push(
        x - gridW / 2,
        (gridH - 1 - y) - gridH / 2,
        z,
      );
      colArr.push(r, g, b);
    }
  }

  return {
    positions: new Float32Array(posArr),
    colors: new Float32Array(colArr),
    count: posArr.length / 3,
    gridW,
    gridH,
  };
}

// ── Circular dot texture ───────────────────────────────────────────────────

function createDotTexture(): THREE.Texture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const gradient = ctx.createRadialGradient(
    size / 2, size / 2, 0,
    size / 2, size / 2, size / 2,
  );
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.6, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.85, 'rgba(255,255,255,0.6)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

// ── Three.js Particle Cloud ────────────────────────────────────────────────

interface ParticleCloudProps {
  data: VoxelData;
  rotationX: number;
  rotationY: number;
  grabbed: boolean;
  zoom: number;
}

function ParticleCloud({ data, rotationX, rotationY, grabbed, zoom }: ParticleCloudProps) {
  const groupRef = useRef<THREE.Group>(null);
  const matRef = useRef<THREE.PointsMaterial>(null);
  const smoothRot = useRef({ x: 0, y: 0 });
  const { viewport } = useThree();

  const dotTexture = useMemo(() => createDotTexture(), []);

  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(data.colors, 3));
    return geo;
  }, [data]);

  // Base point size in local units (1 = spacing between adjacent points)
  const baseSize = 1.5;

  useFrame(() => {
    if (!groupRef.current) return;

    smoothRot.current.x += (rotationX - smoothRot.current.x) * 0.1;
    smoothRot.current.y += (rotationY - smoothRot.current.y) * 0.1;

    groupRef.current.rotation.x = smoothRot.current.x;
    groupRef.current.rotation.y = smoothRot.current.y;

    if (!grabbed) {
      const t = Date.now() * 0.001;
      groupRef.current.rotation.y += Math.sin(t * 0.5) * 0.003;
    }

    const targetScale = (grabbed ? 1.05 : 1) * zoom;
    const s = groupRef.current.scale.x;
    const newS = s + (targetScale - s) * 0.1;
    groupRef.current.scale.set(newS, newS, newS);

    // Scale point size up with zoom so gaps stay filled
    if (matRef.current) {
      matRef.current.size = baseSize * Math.max(1, newS / scale);
    }
  });

  // Orthographic camera: viewport.width/height = world units visible.
  // Scale so grid fills ~85% of the smaller viewport dimension with padding.
  const maxDim = Math.max(data.gridW, data.gridH);
  const viewMin = Math.min(viewport.width, viewport.height);
  const scale = (viewMin * 0.85) / maxDim;

  return (
    <group ref={groupRef} scale={[scale, scale, scale]}>
      <points geometry={geometry}>
        <pointsMaterial
          ref={matRef}
          vertexColors
          size={baseSize}
          sizeAttenuation
          transparent
          opacity={1.0}
          depthWrite={false}
          map={dotTexture}
        />
      </points>
    </group>
  );
}

// ── Main Scene Component ────────────────────────────────────────────────────

interface VoxelSceneProps {
  voxelData: VoxelData | null;
  rotationX: number;
  rotationY: number;
  grabbed: boolean;
  grabX: number;
  grabY: number;
  visible: boolean;
  zoom?: number;
}

export const VoxelScene: React.FC<VoxelSceneProps> = ({
  voxelData,
  rotationX,
  rotationY,
  grabbed,
  visible,
  zoom = 1,
}) => {
  if (!visible || !voxelData) return null;

  return (
    <div style={{ width: '100%', height: '100%', pointerEvents: 'none' }}>
      <Canvas
        orthographic
        camera={{ zoom: 1, position: [0, 0, 100], near: 0.1, far: 1000 }}
        style={{ pointerEvents: 'none', background: 'transparent' }}
        gl={{ alpha: true }}
      >
        <ParticleCloud
          data={voxelData}
          rotationX={rotationX}
          rotationY={rotationY}
          grabbed={grabbed}
          zoom={zoom}
        />
      </Canvas>
    </div>
  );
};
