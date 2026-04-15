import React, { useEffect, useRef, useState } from 'react';
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const Hands: any;
declare const Camera: any;
type Results = any;

import { GraphSim } from './graphSim';
import { GestureDetector, TwoHandZoom } from './gestures';
// import { VoxelEffect } from './voxelEffect'; // disabled
import { RECIPES } from './recipeData';
import type { Recipe } from './recipeData';
import {
  drawRecipe, drawRecipeGraph, drawHandCursor,
  drawHandSkeleton, drawCardSwipeOut,
} from './drawGraph';
import { VoxelScene, imageToVoxels } from './VoxelScene';
import type { VoxelData } from './VoxelScene';

interface Detection {
  label: string;
  bbox: [number, number, number, number];
  conf: number;
}

const CAM_W = 1280;
const CAM_H = 720;
const PIP_W = 360;
const PIP_H = 270;
const DPR = Math.min(window.devicePixelRatio || 1, 3);

const App: React.FC = () => {
  const videoRef       = useRef<HTMLVideoElement>(null);
  const overlayRef     = useRef<HTMLCanvasElement>(null);
  const graphCanvasRef = useRef<HTMLCanvasElement>(null);
  const wsRef          = useRef<WebSocket | null>(null);
  const detsRef        = useRef<Detection[]>([]);
  const frameRef       = useRef(0);

  const gsRef    = useRef<GraphSim | null>(null);
  const gestRef  = useRef(new GestureDetector());
  const twoHandRef = useRef(new TwoHandZoom());
  // const voxelRef = useRef(new VoxelEffect()); // disabled

  const [camOn, setCamOn] = useState(false);
  const [layoutView, setLayoutView] = useState<1 | 2>(1);
  const [activeStep, setActiveStep] = useState<number | null>(null);
  const [recipeIdx, setRecipeIdx] = useState(0);
  const recipeIdxRef = useRef(0); // for use inside render loop closure
  const prevRecipeRef = useRef<Recipe | null>(null); // for swipe-out animation
  const pinchActionCooldown = useRef(0);
  const pinchSeekFrames = useRef(0); // grace period: pinchStart near a step
  const activeStepRef = useRef<number | null>(null);
  const cursorPosRef = useRef<{ x: number; y: number } | null>(null);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const sizeRef = useRef({ w: window.innerWidth, h: window.innerHeight });

  // ── 3D Voxel state ──────────────────────────────────────────────────────
  const [voxelData, setVoxelData] = useState<VoxelData | null>(null);
  const [voxelVisible, setVoxelVisible] = useState(false);
  const [voxelRotX, setVoxelRotX] = useState(0);
  const [voxelRotY, setVoxelRotY] = useState(0);
  const [voxelGrabbed, setVoxelGrabbed] = useState(false);
  const voxelRotRef = useRef({ x: 0, y: 0 });
  const voxelGrabbedRef = useRef(false);
  const voxelDataRef = useRef<VoxelData | null>(null);
  const voxelVisibleRef = useRef(false);
  const [voxelZoom, setVoxelZoom] = useState(1);
  const voxelZoomRef = useRef(1);

  const activateVoxelFromRecipe = (imageSrc: string) => {
    const img = new Image();
    img.onload = () => {
      const data = imageToVoxels(img, 300);
      console.log(`[VOXEL] created ${data.count} voxels from ${data.gridW}x${data.gridH} grid`);
      voxelDataRef.current = data;
      voxelVisibleRef.current = true;
      voxelZoomRef.current = 1;
      setVoxelData(data);
      setVoxelVisible(true);
      setVoxelZoom(1);
      voxelRotRef.current = { x: 0, y: 0 };
      setVoxelRotX(0);
      setVoxelRotY(0);
    };
    img.src = imageSrc;
  };

  // Keep refs in sync with state for use inside render loop
  activeStepRef.current = activeStep;
  recipeIdxRef.current = recipeIdx;

  // ── Init canvas + sim ─────────────────────────────────────────────────
  useEffect(() => {
    const gc = graphCanvasRef.current;
    if (!gc) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    sizeRef.current = { w, h };
    gc.width  = w * DPR;
    gc.height = h * DPR;
    gsRef.current = new GraphSim(w, h);

    const onResize = () => {
      const w2 = window.innerWidth;
      const h2 = window.innerHeight;
      sizeRef.current = { w: w2, h: h2 };
      gc.width  = w2 * DPR;
      gc.height = h2 * DPR;
      gsRef.current?.resize(w2, h2);
    };
    window.addEventListener('resize', onResize);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'v' || e.key === 'V') {
        gsRef.current?.toggleLayout();
        setLayoutView(gsRef.current?.layoutView ?? 1);
      }
      // Number keys 1-5 → open step modal
      const num = parseInt(e.key);
      if (num >= 1 && num <= 5) {
        setActiveStep(num - 1);
      }
      // Escape → close modal or dismiss voxel
      if (e.key === 'Escape') {
        setActiveStep(null);
        voxelVisibleRef.current = false;
        setVoxelVisible(false);
        setVoxelGrabbed(false);
        voxelGrabbedRef.current = false;
      }
      // Arrow keys → navigate steps while modal open
      if (e.key === 'ArrowRight') {
        setActiveStep(prev => {
          // Use current recipe from ref since this is in a closure
          return prev !== null && prev < RECIPES[recipeIdxRef.current].steps.length - 1 ? prev + 1 : prev;
        });
      }
      if (e.key === 'ArrowLeft') {
        setActiveStep(prev => prev !== null && prev > 0 ? prev - 1 : prev);
      }
      // R key → cycle recipes (keyboard fallback)
      if (e.key === 'r' || e.key === 'R') {
        setRecipeIdx(prev => (prev + 1) % RECIPES.length);
        setActiveStep(null);
        voxelVisibleRef.current = false;
        setVoxelVisible(false);
        voxelGrabbedRef.current = false;
        setVoxelGrabbed(false);
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // ── WebSocket ─────────────────────────────────────────────────────────
  useEffect(() => {
    let ws: WebSocket; let dead = false;
    const connect = () => {
      if (dead) return;
      ws = new WebSocket('ws://localhost:8000/ws');
      ws.onmessage = (e) => { const d = JSON.parse(e.data); if (d.objects) detsRef.current = d.objects; };
      ws.onclose = () => { if (!dead) setTimeout(connect, 1500); };
      ws.onerror = () => {};
      wsRef.current = ws;
    };
    connect();
    return () => { dead = true; ws?.close(); };
  }, []);

  // ── MediaPipe + rendering ─────────────────────────────────────────────
  useEffect(() => {
    if (!videoRef.current || !overlayRef.current || !graphCanvasRef.current) return;

    const hands = new Hands({
      locateFile: (f: string) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${f}`,
    });
    hands.setOptions({ maxNumHands: 2, modelComplexity: 1, minDetectionConfidence: 0.6, minTrackingConfidence: 0.7 });

    hands.onResults((res: Results) => {
      const oc   = overlayRef.current!;
      const gc   = graphCanvasRef.current!;
      const octx = oc.getContext('2d')!;
      const gctx = gc.getContext('2d')!;
      const gs   = gsRef.current;

      const { w: CW, h: CH } = sizeRef.current;

      if (gs) gs.tick();

      // ── Recipe canvas (HiDPI) ─────────────────────────────────────────
      gctx.save();
      gctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      gctx.fillStyle = '#f5f0eb';
      gctx.fillRect(0, 0, CW, CH);

      if (gs) {
        const currentRecipe = RECIPES[recipeIdxRef.current];

        // Recipe content (always overview, zoom/pan still works)
        gctx.save();
        gctx.translate(gs.panX, gs.panY);
        gctx.scale(gs.zoom, gs.zoom);

        const drawFn = gs.layoutView === 2 ? drawRecipeGraph : drawRecipe;
        const result = drawFn(gctx, CW, CH, gs.hoveredStep, -1, 'overview', currentRecipe);
        gs.stepBounds = result.stepBounds;
        gs.ingredientBounds = result.ingredientBounds;

        gctx.restore();

        // Card-off-deck swipe animation (old recipe sliding out on top)
        if (gs.cardSwipe.active && prevRecipeRef.current) {
          drawCardSwipeOut(
            gctx, CW, CH,
            gs.cardSwipe.progress,
            gs.cardSwipe.direction,
            prevRecipeRef.current,
          );
        }
      }

      // ── PiP overlay canvas ────────────────────────────────────────────
      octx.save();
      octx.clearRect(0, 0, oc.width, oc.height);

      // YOLO detection boxes
      for (const d of detsRef.current) {
        const [x1, y1, x2, y2] = d.bbox;
        octx.strokeStyle = 'rgba(255,255,255,0.5)';
        octx.lineWidth = 0.8;
        octx.strokeRect(x1, y1, x2 - x1, y2 - y1);
        octx.fillStyle = 'rgba(255,255,255,0.6)';
        octx.font = '9px monospace';
        octx.fillText(d.label, x1 + 4, y1 + 11);
      }

      // Voxel point-cloud effect disabled

      // ── Hand tracking + gestures ──────────────────────────────────────
      const hands2 = res.multiHandLandmarks ?? [];

      // Two-hand zoom — in overview and voxel states (not step modal)
      let twoHandZooming = false;
      if (gs && hands2.length >= 2 && activeStepRef.current === null) {
        const mirrored = hands2.map((h: any) =>
          h.map((lm: any) => ({ ...lm, x: 1 - lm.x })),
        );
        const bothPinching = mirrored.every((h: any) => {
          const thumb = h[4], idx = h[8];
          const dx = (thumb.x - idx.x) * CAM_W;
          const dy = (thumb.y - idx.y) * CAM_H;
          return Math.sqrt(dx * dx + dy * dy) < 80;
        });
        if (bothPinching) {
          const z2 = twoHandRef.current.detect(mirrored, CAM_W, CAM_H);
          if (z2.active && Math.abs(z2.zoomDelta) > 1.5) {
            twoHandZooming = true;
            if (voxelVisibleRef.current) {
              // Zoom the voxel scene
              const sensitivity = 0.004;
              const factor = 1 + z2.zoomDelta * sensitivity;
              voxelZoomRef.current = Math.max(0.3, Math.min(5, voxelZoomRef.current * factor));
              if (frameRef.current % 2 === 0) {
                setVoxelZoom(voxelZoomRef.current);
              }
            } else {
              // Zoom the recipe canvas
              const fx = (z2.focusPt.x / CAM_W) * CW;
              const fy = (z2.focusPt.y / CAM_H) * CH;
              gs.applyZoomDelta(z2.zoomDelta, fx, fy);
            }
          }
        } else {
          twoHandRef.current.detect([], CAM_W, CAM_H);
        }
      } else {
        twoHandRef.current.detect([], CAM_W, CAM_H);
      }

      // Single-hand gestures (first hand)
      if (hands2.length > 0 && gs) {
        const rawLms = hands2[0];

        // Mirror-flip landmarks, then detect
        const lms = rawLms.map((lm: any) => ({ ...lm, x: 1 - lm.x }));
        const g = gestRef.current.detect(lms, CAM_W, CAM_H);

        // Draw hand skeletons on PiP overlay
        for (const h of hands2) {
          const vizLms = h.map((lm: any) => ({
            x: lm.x * CAM_W,
            y: lm.y * CAM_H,
          }));
          drawHandSkeleton(octx, vizLms, g.isPinching);
        }

        // Map gesture coords to screen space
        const gx  = (g.indexTip.x / CAM_W) * CW;
        const gy  = (g.indexTip.y / CAM_H) * CH;
        const gpx = (g.pinchMidpoint.x / CAM_W) * CW;
        const gpy = (g.pinchMidpoint.y / CAM_H) * CH;

        // ── Hover ────────────────────────────────────────────────────────
        // Always update hover (including on pinchStart frame so selection works)
        gs.hoverAt(gx, gy);

        // ── Cooldown (always tick) ──────────────────────────────────────
        if (pinchActionCooldown.current > 0) {
          pinchActionCooldown.current--;
        }

        // ── State machine: determine current interaction state ──────────
        // States: 'overview' | 'step' | 'voxel'
        const interactionState = voxelVisibleRef.current
          ? 'voxel'
          : activeStepRef.current !== null
            ? 'step'
            : 'overview';

        // ── Palm wave → exit current state, or toggle layout ────────────
        // (works in ALL states)
        if (g.palmWave) {
          if (interactionState === 'step') {
            setActiveStep(null);
            console.log('[WAVE] closed step modal');
          } else if (interactionState === 'voxel') {
            voxelVisibleRef.current = false;
            setVoxelVisible(false);
            setVoxelGrabbed(false);
            voxelGrabbedRef.current = false;
            console.log('[WAVE] dismissed voxel');
          } else {
            // Palm wave in overview → next recipe
            const oldIdx = recipeIdxRef.current;
            const newIdx = (oldIdx + 1) % RECIPES.length;
            console.log(`[WAVE] recipe ${oldIdx} → ${newIdx}`);
            prevRecipeRef.current = RECIPES[oldIdx];
            recipeIdxRef.current = newIdx;
            setRecipeIdx(newIdx);
            setActiveStep(null);
            gs.startCardSwipe(1);
          }
        }

        // ── VOXEL STATE: only pinch-to-rotate (skip if two-hand zooming) ──
        if (interactionState === 'voxel' && voxelDataRef.current && !twoHandZooming) {
          if (g.isPinching) {
            if (!voxelGrabbedRef.current) {
              voxelGrabbedRef.current = true;
              setVoxelGrabbed(true);
            }
            voxelRotRef.current.y += g.handAngleDelta * 2;
            const dy = (g.indexTip.y / CAM_H) - 0.5;
            voxelRotRef.current.x = dy * Math.PI * 0.8;
            if (frameRef.current % 2 === 0) {
              setVoxelRotX(voxelRotRef.current.x);
              setVoxelRotY(voxelRotRef.current.y);
            }
          } else if (voxelGrabbedRef.current) {
            voxelGrabbedRef.current = false;
            setVoxelGrabbed(false);
          }
        }

        // ── STEP STATE: only flick to navigate ──────────────────────────
        if (interactionState === 'step') {
          const curRecipe = RECIPES[recipeIdxRef.current];
          if (g.swipe === 'left') {
            setActiveStep(prev => {
              if (prev === null) return null;
              const next = prev < curRecipe.steps.length - 1 ? prev + 1 : prev;
              console.log(`[ADVANCE] step ${prev} → ${next}`);
              return next;
            });
          }
          if (g.swipe === 'right') {
            setActiveStep(prev => {
              if (prev === null) return null;
              const next = prev > 0 ? prev - 1 : prev;
              console.log(`[RETREAT] step ${prev} → ${next}`);
              return next;
            });
          }
        }

        // ── OVERVIEW STATE: all recipe gestures ─────────────────────────
        if (interactionState === 'overview') {
          let didPinchSelect = false;

          // Pinch on recipe image → activate voxel
          {
            const imgRight = CW - 16;
            const imgLeft = imgRight - PIP_W;
            const imgBottom = CH - (16 + PIP_H + 12);
            const imgTop = imgBottom - PIP_W;
            const overImage = gx >= imgLeft && gx <= imgRight && gy >= imgTop && gy <= imgBottom;

            if (g.pinchStart && overImage) {
              const recipe = RECIPES[recipeIdxRef.current];
              if (recipe.image) {
                activateVoxelFromRecipe(recipe.image);
                console.log(`[VOXEL] activating from recipe image: ${recipe.image}`);
              }
              didPinchSelect = true;
              pinchActionCooldown.current = 30;
            }
          }

          // Pinch → always open step 1
          if (!didPinchSelect && g.pinchStart && pinchActionCooldown.current === 0) {
            console.log(`[PINCH-DBG] pinchStart → opening step 1`);
            setActiveStep(0);
            pinchActionCooldown.current = 30;
          }

          // Rotation → toggle list/graph view
          if (g.rotate) {
            gsRef.current?.toggleLayout();
            setLayoutView(gsRef.current?.layoutView ?? 1);
            console.log(`[ROTATE] toggled layout → ${gsRef.current?.layoutView === 2 ? 'GRAPH' : 'LIST'}`);
          }
        }

        // ── DEBUG: draw step bounds + cursor world pos ──────────────────
        const worldCursor = gs.toWorld(gx, gy);
        gctx.save();
        gctx.translate(gs.panX, gs.panY);
        gctx.scale(gs.zoom, gs.zoom);
        for (const b of gs.stepBounds) {
          gctx.strokeStyle = gs.hoveredStep === b.index ? 'rgba(0,200,0,0.8)' : 'rgba(255,0,0,0.4)';
          gctx.lineWidth = 2 / gs.zoom;
          gctx.strokeRect(b.x, b.y, b.w, b.h);
        }
        // Draw cursor in world space
        gctx.fillStyle = 'rgba(0,0,255,0.6)';
        gctx.beginPath();
        gctx.arc(worldCursor.x, worldCursor.y, 8 / gs.zoom, 0, Math.PI * 2);
        gctx.fill();
        gctx.restore();

        // ── DEBUG: L-shape thumb-index line (on PiP webcam overlay) ─────
        {
          // Use raw (un-mirrored) landmark positions in camera-pixel space for PiP
          const rawLm = hands2[0];
          const thumbPx = { x: rawLm[4].x * CAM_W, y: rawLm[4].y * CAM_H };
          const indexPx = { x: rawLm[8].x * CAM_W, y: rawLm[8].y * CAM_H };

          const lineColor = g.isLShape
            ? 'rgba(0, 200, 100, 0.8)'   // green when L-shape detected
            : 'rgba(200, 80, 80, 0.3)';   // dim red otherwise
          octx.beginPath();
          octx.moveTo(thumbPx.x, thumbPx.y);
          octx.lineTo(indexPx.x, indexPx.y);
          octx.strokeStyle = lineColor;
          octx.lineWidth = g.isLShape ? 3 : 1.5;
          octx.stroke();

          // Draw dots at thumb and index
          for (const [px, py, label] of [[thumbPx.x, thumbPx.y, 'T'], [indexPx.x, indexPx.y, 'I']] as [number, number, string][]) {
            octx.beginPath();
            octx.arc(px, py, 6, 0, Math.PI * 2);
            octx.fillStyle = lineColor;
            octx.fill();
            octx.fillStyle = '#fff';
            octx.font = '8px monospace';
            octx.textAlign = 'center';
            octx.textBaseline = 'middle';
            octx.fillText(label, px, py);
          }

          // Show rotation accumulator as an arc
          if (g.isLShape && Math.abs(g.rotationAccum) > 0.05) {
            const midX = (thumbPx.x + indexPx.x) / 2;
            const midY = (thumbPx.y + indexPx.y) / 2;
            octx.beginPath();
            octx.arc(midX, midY, 30, g.thumbIndexAngle, g.thumbIndexAngle + g.rotationAccum);
            octx.strokeStyle = 'rgba(0, 200, 100, 0.6)';
            octx.lineWidth = 4;
            octx.stroke();
          }
        }

        // ── DEBUG: open palm indicator on PiP ─────────────────────────
        if (g.isOpenPalm) {
          octx.fillStyle = 'rgba(100, 200, 255, 0.5)';
          octx.font = '14px monospace';
          octx.textAlign = 'left';
          octx.fillText('OPEN PALM', 10, 20);
        }

        // ── DEBUG: state indicators ──────────────────────────────────────
        gctx.font = '13px monospace';
        gctx.fillStyle = 'rgba(0,0,0,0.8)';
        gctx.fillText(
          `pinch: ${g.isPinching}  pStart: ${g.pinchStart}  hover: ${gs.hoveredStep}  state: ${interactionState}  cd: ${pinchActionCooldown.current}  palm: ${g.isOpenPalm}`,
          20, CH - 40,
        );
        gctx.fillStyle = Math.abs(g.flickDy) > 35 ? 'rgba(0,200,0,0.9)' : 'rgba(255,0,0,0.9)';
        gctx.fillText(
          `flickDy: ${g.flickDy}  recentDy: ${g.recentDy}  cd: ${g.flickCooldown}  hist: ${g.flickHistLen}  armed: ${g.flickArmed}  2fin: ${g.twoFingersUp}  swipe: ${g.swipe ?? 'none'}`,
          20, CH - 20,
        );

        // ── Hand cursor on recipe canvas ────────────────────────────────
        drawHandCursor(gctx, { x: gx, y: gy }, g.isPinching, { x: gpx, y: gpy }, false);

        // Update cursor position for overlay dot (throttle to every 3 frames)
        cursorPosRef.current = { x: gx, y: gy };
        if (frameRef.current % 3 === 0) {
          setCursorPos({ x: gx, y: gy });
        }
      }

      gctx.restore();
      octx.restore();

      // ── YOLO frame ────────────────────────────────────────────────────
      frameRef.current++;
      if (frameRef.current % 6 === 0 && wsRef.current?.readyState === WebSocket.OPEN) {
        const t = document.createElement('canvas');
        t.width = CAM_W; t.height = CAM_H;
        t.getContext('2d')!.drawImage(videoRef.current!, 0, 0, CAM_W, CAM_H);
        wsRef.current.send(JSON.stringify({ image: t.toDataURL('image/jpeg', 0.6), timestamp: Date.now() }));
      }
    });

    const cam = new Camera(videoRef.current, {
      onFrame: async () => { await hands.send({ image: videoRef.current! }); },
      width: CAM_W, height: CAM_H,
    });
    cam.start().then(() => setCamOn(true));
    return () => cam.stop();
  }, []);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#f5f0eb]">

      {/* Recipe canvas (fullscreen) */}
      <canvas
        ref={graphCanvasRef}
        style={{ width: '100%', height: '100%', display: 'block' }}
      />

      {/* View toggle (top right) */}
      <div className="absolute z-10" style={{ top: 16, right: 16, display: 'flex', gap: 8 }}>
        <button
          className="font-mono text-[10px] px-3 py-1.5 rounded-md"
          style={{
            background: 'rgba(0,0,0,0.06)',
            color: 'rgba(0,0,0,0.4)',
            border: '1px solid rgba(0,0,0,0.08)',
            cursor: 'pointer',
          }}
          onClick={() => {
            gsRef.current?.toggleLayout();
            setLayoutView(gsRef.current?.layoutView ?? 1);
          }}
        >
          {layoutView === 1 ? 'LIST' : 'GRAPH'} view (v)
        </button>
      </div>

      {/* 3D Voxel Scene — rendered inside the recipe image box below */}

      {/* Recipe indicator (top left) */}
      <div
        className="absolute z-10 font-mono text-[10px] px-3 py-1.5 rounded-md"
        style={{
          top: 16,
          left: 16,
          background: 'rgba(0,0,0,0.06)',
          color: 'rgba(0,0,0,0.4)',
          border: '1px solid rgba(0,0,0,0.08)',
          display: 'flex', gap: 6, alignItems: 'center',
        }}
      >
        {RECIPES.map((_, i) => (
          <div
            key={i}
            style={{
              width: 6, height: 6, borderRadius: '50%',
              background: i === recipeIdx ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.12)',
              cursor: 'pointer',
            }}
            onClick={() => {
              prevRecipeRef.current = RECIPES[recipeIdx];
              gsRef.current?.startCardSwipe(1);
              setRecipeIdx(i);
              setActiveStep(null);
              voxelVisibleRef.current = false;
              setVoxelVisible(false);
              voxelGrabbedRef.current = false;
              setVoxelGrabbed(false);
            }}
          />
        ))}
        <span style={{ marginLeft: 4 }}>recipe {recipeIdx + 1}/{RECIPES.length} (r)</span>
      </div>

      {/* Recipe image (small square above webcam PiP) */}
      {RECIPES[recipeIdx].image && (
        <div
          className="absolute overflow-hidden z-10"
          style={{
            bottom: 16 + PIP_H + 12,
            right: 16,
            width: PIP_W,
            height: PIP_W,
            borderRadius: 12,
            border: '1px solid rgba(0,0,0,0.08)',
            boxShadow: '0 2px 12px rgba(0,0,0,0.1)',
          }}
        >
          <img
            src={RECIPES[recipeIdx].image}
            alt={RECIPES[recipeIdx].title}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              display: 'block',
            }}
          />
        </div>
      )}

      {/* Particle cloud (centered overlay) */}
      {voxelVisible && (
        <div
          className="absolute z-15 pointer-events-none"
          style={{
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            width: '60vw',
            height: '60vh',
            borderRadius: 16,
          }}
        >
          <VoxelScene
            voxelData={voxelData}
            rotationX={voxelRotX}
            rotationY={voxelRotY}
            grabbed={voxelGrabbed}
            grabX={0}
            grabY={0}
            zoom={voxelZoom}
            visible={voxelVisible}
          />
        </div>
      )}

      {/* Camera PiP (bottom right, above modal) */}
      <div
        className="absolute overflow-hidden z-30"
        style={{
          bottom: 16,
          right: 16,
          width: PIP_W,
          height: PIP_H,
          borderRadius: 12,
          border: '1px solid rgba(0,0,0,0.08)',
          boxShadow: '0 2px 12px rgba(0,0,0,0.1)',
        }}
      >
        <video
          ref={videoRef}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', transform: 'scaleX(-1)' }}
        />
        <canvas
          ref={overlayRef}
          width={CAM_W}
          height={CAM_H}
          className="absolute inset-0"
          style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }}
        />
        {!camOn && (
          <div className="absolute inset-0 bg-black/80 flex items-center justify-center">
            <span className="text-[8px] text-white/40 font-mono">loading…</span>
          </div>
        )}
      </div>

      {/* Cursor dot overlay (visible above modal) */}
      {cursorPos && (
        <div
          className="absolute pointer-events-none"
          style={{
            zIndex: 25,
            left: cursorPos.x - 10,
            top: cursorPos.y - 10,
            width: 20,
            height: 20,
            borderRadius: '50%',
            background: 'rgba(59, 130, 246, 0.5)',
            border: '2px solid rgba(59, 130, 246, 0.8)',
            transition: 'left 0.05s, top 0.05s',
          }}
        />
      )}

      {/* Step modal */}
      {activeStep !== null && RECIPES[recipeIdx].steps[activeStep] && (() => {
        const step = RECIPES[recipeIdx].steps[activeStep];
        return (
          <div
            className="absolute inset-0 z-20 flex items-center justify-center"
            style={{ background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(8px)' }}
            onClick={() => setActiveStep(null)}
          >
            <div
              className="relative"
              style={{
                width: '90%',
                maxWidth: 640,
                maxHeight: '80vh',
                background: '#faf8f5',
                borderRadius: 16,
                boxShadow: '0 24px 80px rgba(0,0,0,0.2)',
                overflow: 'auto',
                padding: '40px 44px',
              }}
              onClick={e => e.stopPropagation()}
            >
              {/* Step number + navigation */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{
                    width: 36, height: 36, borderRadius: '50%',
                    background: 'rgba(0,0,0,0.08)', display: 'flex',
                    alignItems: 'center', justifyContent: 'center',
                    fontFamily: 'monospace', fontSize: 14, fontWeight: 700,
                    color: 'rgba(0,0,0,0.5)',
                  }}>
                    {step.number}
                  </div>
                  {step.time && (
                    <span style={{ fontFamily: 'monospace', fontSize: 11, color: 'rgba(0,0,0,0.3)' }}>
                      {step.time}
                    </span>
                  )}
                </div>

                {/* Progress dots */}
                <div style={{ display: 'flex', gap: 6 }}>
                  {RECIPES[recipeIdx].steps.map((_, i) => (
                    <div
                      key={i}
                      style={{
                        width: 8, height: 8, borderRadius: '50%',
                        background: i === activeStep ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.1)',
                        cursor: 'pointer',
                      }}
                      onClick={() => setActiveStep(i)}
                    />
                  ))}
                </div>
              </div>

              {/* Title */}
              <h2 style={{
                fontFamily: 'Georgia, serif', fontSize: 24, fontWeight: 700,
                color: 'rgba(0,0,0,0.8)', margin: '0 0 16px 0',
              }}>
                {step.title}
              </h2>

              {/* Description */}
              <p style={{
                fontFamily: 'Georgia, serif', fontSize: 15, lineHeight: 1.7,
                color: 'rgba(0,0,0,0.55)', margin: '0 0 28px 0',
              }}>
                {step.description}
              </p>

              {/* Ingredients */}
              {step.ingredients.length > 0 && (
                <div>
                  <div style={{
                    fontFamily: 'monospace', fontSize: 9, letterSpacing: 1.5,
                    color: 'rgba(0,0,0,0.25)', textTransform: 'uppercase' as const,
                    marginBottom: 10,
                  }}>
                    Ingredients
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap' as const, gap: 8 }}>
                    {step.ingredients.map((ing, i) => (
                      <span
                        key={i}
                        style={{
                          fontFamily: 'monospace', fontSize: 12,
                          color: 'rgba(0,0,0,0.45)',
                          background: 'rgba(0,0,0,0.04)',
                          padding: '4px 10px',
                          borderRadius: 6,
                        }}
                      >
                        {ing}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Nav arrows */}
              <div style={{
                display: 'flex', justifyContent: 'space-between',
                marginTop: 32, paddingTop: 20,
                borderTop: '1px solid rgba(0,0,0,0.06)',
              }}>
                <button
                  style={{
                    fontFamily: 'monospace', fontSize: 11, color: 'rgba(0,0,0,0.3)',
                    background: 'none', border: 'none', cursor: 'pointer',
                    visibility: activeStep > 0 ? 'visible' : 'hidden',
                  }}
                  onClick={() => setActiveStep(activeStep - 1)}
                >
                  prev
                </button>
                <button
                  style={{
                    fontFamily: 'monospace', fontSize: 11, color: 'rgba(0,0,0,0.3)',
                    background: 'none', border: 'none', cursor: 'pointer',
                    visibility: activeStep < RECIPES[recipeIdx].steps.length - 1 ? 'visible' : 'hidden',
                  }}
                  onClick={() => setActiveStep(activeStep + 1)}
                >
                  next
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

export default App;
