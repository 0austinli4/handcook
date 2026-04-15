import React, { useRef, useMemo, useEffect } from 'react';
import { Canvas, useFrame, useThree, useLoader } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import * as THREE from 'three';

// ── Types ──────────────────────────────────────────────────────────────────

export interface IngredientPin {
  name: string;
  x: number;        // % position 0–100 on the image
  y: number;
  depth: number;    // 0 (short pin) – 4 (tallest pin)
}

export interface DepthPinData {
  dish: string;
  ingredients: IngredientPin[];
}

// ── Pin heights per depth level ────────────────────────────────────────────

const PIN_HEIGHTS = [0.8, 1.6, 2.6, 3.8, 5];

// ── Tiny particle cloud at each pin top ───────────────────────────────────

function PinCloud({ position, count = 18, radius = 0.35 }: {
  position: [number, number, number];
  count?: number;
  radius?: number;
}) {
  const ref = useRef<THREE.Points>(null);

  const geo = useMemo(() => {
    const pts = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      // Random point in a sphere
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const r = radius * Math.cbrt(Math.random()); // uniform volume distribution
      pts[i * 3]     = Math.sin(phi) * Math.cos(theta) * r;
      pts[i * 3 + 1] = Math.sin(phi) * Math.sin(theta) * r;
      pts[i * 3 + 2] = Math.cos(phi) * r;
      sizes[i] = 0.04 + Math.random() * 0.06;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.setAttribute('size', new THREE.Float32BufferAttribute(sizes, 1));
    return g;
  }, [count, radius]);

  // Gentle drift animation
  useFrame(() => {
    if (!ref.current) return;
    const t = Date.now() * 0.001;
    ref.current.rotation.y = t * 0.15;
    ref.current.rotation.x = Math.sin(t * 0.2) * 0.1;
  });

  return (
    <points ref={ref} position={position} geometry={geo}>
      <pointsMaterial
        color="#ffffff"
        size={0.08}
        sizeAttenuation
        transparent
        opacity={0.5}
        depthWrite={false}
      />
    </points>
  );
}

// ── Image Plane + Pins ─────────────────────────────────────────────────────

interface PinBoardProps {
  imageSrc: string;
  data: DepthPinData;
  rotationX: number;
  rotationY: number;
  grabbed: boolean;
  zoom: number;
}

function PinBoard({ imageSrc, data, rotationX, rotationY, grabbed, zoom }: PinBoardProps) {
  const groupRef = useRef<THREE.Group>(null);
  const smoothRot = useRef({ x: -0.6, y: 0 }); // start tilted ~35deg
  const propsRef = useRef({ rotationX, rotationY, grabbed, zoom });
  propsRef.current = { rotationX, rotationY, grabbed, zoom };
  const { viewport } = useThree();

  // Load the food image as a texture
  const texture = useLoader(THREE.TextureLoader, imageSrc);

  // Compute plane dimensions — keep small enough to not clip when rotated
  const aspect = texture.image ? texture.image.width / texture.image.height : 4 / 3;
  const viewMin = Math.min(viewport.width, viewport.height);
  const planeW = viewMin * 0.55;
  const planeH = planeW / aspect;

  // Build pin data
  const pinData = useMemo(() => {
    return data.ingredients.map((ing) => {
      const wx = (ing.x / 100 - 0.5) * planeW;
      const wy = (0.5 - ing.y / 100) * planeH;
      const h = PIN_HEIGHTS[ing.depth] ?? 2.6;
      return { wx, wy, h, name: ing.name, depth: ing.depth };
    });
  }, [data, planeW, planeH]);

  const dotGeom = useMemo(() => {
    const dp: number[] = [];
    for (const p of pinData) {
      dp.push(p.wx, p.wy, 0.05);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(dp), 3));
    return geo;
  }, [pinData]);

  const dotTexture = useMemo(() => {
    const size = 32;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.5, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }, []);

  useFrame(() => {
    if (!groupRef.current) return;
    const p = propsRef.current;

    smoothRot.current.x += (p.rotationX - smoothRot.current.x) * 0.08;
    smoothRot.current.y += (p.rotationY - smoothRot.current.y) * 0.08;

    groupRef.current.rotation.x = smoothRot.current.x;
    groupRef.current.rotation.y = smoothRot.current.y;

    // Subtle idle drift
    if (!p.grabbed) {
      const t = Date.now() * 0.001;
      groupRef.current.rotation.y += Math.sin(t * 0.3) * 0.002;
    }

    const targetScale = (p.grabbed ? 1.03 : 1) * p.zoom;
    const s = groupRef.current.scale.x;
    const newS = s + (targetScale - s) * 0.08;
    groupRef.current.scale.set(newS, newS, newS);
  });

  return (
    <group ref={groupRef}>
      {/* Food image as a flat plane */}
      <mesh>
        <planeGeometry args={[planeW, planeH]} />
        <meshBasicMaterial map={texture} side={THREE.DoubleSide} />
      </mesh>

      {/* Subtle shadow plane underneath */}
      <mesh position={[0, 0, -0.1]}>
        <planeGeometry args={[planeW + 0.3, planeH + 0.3]} />
        <meshBasicMaterial color="#000" transparent opacity={0.12} side={THREE.DoubleSide} />
      </mesh>

      {/* Pin lines — using drei Line for proper width */}
      {pinData.map((pin, i) => (
        <Line
          key={`line-${i}`}
          points={[[pin.wx, pin.wy, 0.02], [pin.wx, pin.wy, pin.h]]}
          color="white"
          lineWidth={1.5}
          transparent
          opacity={0.7}
        />
      ))}

      {/* Particle cloud at each pin top */}
      {pinData.map((pin, i) => (
        <PinCloud
          key={`cloud-${i}`}
          position={[pin.wx, pin.wy, pin.h]}
          count={14 + pin.depth * 4}
          radius={0.25 + pin.depth * 0.05}
        />
      ))}

      {/* Base dots */}
      <points geometry={dotGeom}>
        <pointsMaterial
          color="#ffffff"
          size={0.3}
          sizeAttenuation
          transparent
          opacity={0.7}
          map={dotTexture}
          depthWrite={false}
        />
      </points>

      {/* Labels at pin tops */}
      {pinData.map((pin, i) => (
        <Html
          key={i}
          position={[pin.wx, pin.wy, pin.h + 0.2]}
          center
          style={{
            pointerEvents: 'none',
            userSelect: 'none',
          }}
        >
          <div style={{
            fontFamily: 'monospace',
            fontSize: 15,
            color: '#fff',
            background: 'rgba(0,0,0,0.55)',
            backdropFilter: 'blur(4px)',
            padding: '4px 10px',
            borderRadius: 4,
            whiteSpace: 'nowrap',
            borderBottom: `2px solid rgba(255,255,255,${0.3 + pin.depth * 0.15})`,
          }}>
            {pin.name}
          </div>
        </Html>
      ))}
    </group>
  );
}

// ── Main Scene Component ───────────────────────────────────────────────────

interface DepthPinSceneProps {
  imageSrc: string;
  data: DepthPinData;
  rotationX: number;
  rotationY: number;
  grabbed: boolean;
  visible: boolean;
  zoom?: number;
}

export const DepthPinScene: React.FC<DepthPinSceneProps> = ({
  imageSrc,
  data,
  rotationX,
  rotationY,
  grabbed,
  visible,
  zoom = 1,
}) => {
  if (!visible) return null;

  return (
    <div style={{ width: '100%', height: '100%', pointerEvents: 'none' }}>
      <Canvas
        orthographic
        camera={{ zoom: 40, position: [0, 0, 50], near: 0.1, far: 500 }}
        style={{ pointerEvents: 'none', background: 'transparent' }}
        gl={{ alpha: true, antialias: true }}
      >
        <React.Suspense fallback={null}>
          <PinBoard
            imageSrc={imageSrc}
            data={data}
            rotationX={rotationX}
            rotationY={rotationY}
            grabbed={grabbed}
            zoom={zoom}
          />
        </React.Suspense>
      </Canvas>
    </div>
  );
};
