import React, { useEffect, useRef, useState } from 'react';

import { GraphSim } from './graphSim';
import { RECIPES } from './recipeData';
import type { Recipe } from './recipeData';
import {
  drawRecipe, drawRecipeGraph, drawHandCursor,
  drawCardSwipeOut,
} from './drawGraph';
import { VoxelScene, imageToVoxels } from './VoxelScene';
import type { VoxelData } from './VoxelScene';
import { CHANNEL_NAME } from './channelTypes';
import type { GestureFrameMessage, ChannelMessage } from './channelTypes';
import { DepthPinScene } from './DepthPinScene';
import type { DepthPinData } from './DepthPinScene';
import { recipeToDepthCard } from './depthData';

const DPR = Math.min(window.devicePixelRatio || 1, 3);

const RecipeTab: React.FC = () => {
  const graphCanvasRef = useRef<HTMLCanvasElement>(null);
  const gsRef          = useRef<GraphSim | null>(null);
  const frameRef       = useRef(0);

  const [layoutView, setLayoutView] = useState<1 | 2>(1);
  const [activeStep, setActiveStep] = useState<number | null>(null);
  const [recipeIdx, setRecipeIdx] = useState(0);
  const recipeIdxRef    = useRef(0);
  const prevRecipeRef   = useRef<Recipe | null>(null);
  const pinchActionCooldown = useRef(0);
  const activeStepRef   = useRef<number | null>(null);
  const cursorPosRef    = useRef<{ x: number; y: number } | null>(null);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const sizeRef = useRef({ w: window.innerWidth, h: window.innerHeight });

  // Voxel state
  const [voxelData, setVoxelData]       = useState<VoxelData | null>(null);
  const [voxelVisible, setVoxelVisible] = useState(false);
  const [voxelRotX, setVoxelRotX]       = useState(0);
  const [voxelRotY, setVoxelRotY]       = useState(0);
  const [voxelGrabbed, setVoxelGrabbed] = useState(false);
  const voxelRotRef      = useRef({ x: 0, y: 0 });
  const voxelGrabbedRef  = useRef(false);
  const voxelDataRef     = useRef<VoxelData | null>(null);
  const voxelVisibleRef  = useRef(false);
  const [voxelZoom, setVoxelZoom] = useState(1);
  const voxelZoomRef = useRef(1);

  // Depth card state
  const [depthData, setDepthData]         = useState<DepthPinData | null>(null);
  const depthDataRef     = useRef<DepthPinData | null>(null);
  const [depthVisible, setDepthVisible]   = useState(false);
  const depthVisibleRef  = useRef(false);
  const [depthRX, setDepthRX]             = useState(0);
  const [depthRY, setDepthRY]             = useState(0);
  const [depthSpread, setDepthSpread]     = useState(0);
  const [depthScale, setDepthScale]       = useState(1);
  const depthRXRef     = useRef(0);
  const depthRYRef     = useRef(0);
  const depthSpreadRef = useRef(0);
  const depthScaleRef  = useRef(1);

  // Latest gesture from webcam tab
  const latestMsg = useRef<GestureFrameMessage | null>(null);
  const lastProcessedFrame = useRef(-1);
  const hasHands = useRef(false);

  const PIP_W = 360;
  const PIP_H = 270;

  const activateVoxelFromRecipe = (imageSrc: string) => {
    const img = new Image();
    img.onload = () => {
      const data = imageToVoxels(img, 300);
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

  const activateDepthCard = (recipe: Recipe) => {
    const data = recipeToDepthCard(recipe);
    setDepthData(data);
    depthDataRef.current = data;
    depthVisibleRef.current = true;
    depthSpreadRef.current = 0;
    depthScaleRef.current = 1;
    depthRXRef.current = -0.6;  // start tilted (isometric)
    depthRYRef.current = 0.3;   // slight Y rotation
    setDepthVisible(true);
    setDepthSpread(0);
    setDepthScale(1);
    setDepthRX(-0.6);
    setDepthRY(0.3);
  };

  // Keep refs in sync
  activeStepRef.current = activeStep;
  recipeIdxRef.current = recipeIdx;

  // Init canvas + sim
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
      const num = parseInt(e.key);
      if (num >= 1 && num <= 5) setActiveStep(num - 1);
      if (e.key === 'Escape') {
        setActiveStep(null);
        voxelVisibleRef.current = false;
        setVoxelVisible(false);
        setVoxelGrabbed(false);
        voxelGrabbedRef.current = false;
        depthVisibleRef.current = false;
        setDepthVisible(false);
      }
      if (e.key === 'ArrowRight') {
        setActiveStep(prev =>
          prev !== null && prev < RECIPES[recipeIdxRef.current].steps.length - 1 ? prev + 1 : prev,
        );
      }
      if (e.key === 'ArrowLeft') {
        setActiveStep(prev => prev !== null && prev > 0 ? prev - 1 : prev);
      }
      if (e.key === 'r' || e.key === 'R') {
        setRecipeIdx(prev => (prev + 1) % RECIPES.length);
        setActiveStep(null);
        voxelVisibleRef.current = false;
        setVoxelVisible(false);
        voxelGrabbedRef.current = false;
        setVoxelGrabbed(false);
        depthVisibleRef.current = false;
        setDepthVisible(false);
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // BroadcastChannel listener
  useEffect(() => {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (ev: MessageEvent<ChannelMessage>) => {
      const msg = ev.data;
      if (msg.type === 'gesture-frame') {
        latestMsg.current = msg;
        hasHands.current = true;
      } else if (msg.type === 'no-hands') {
        hasHands.current = false;
        latestMsg.current = null;
      }
    };
    return () => channel.close();
  }, []);

  // Render loop (runs at 60fps via rAF)
  useEffect(() => {
    let raf: number;

    const loop = () => {
      const gc = graphCanvasRef.current;
      const gs = gsRef.current;
      if (!gc || !gs) { raf = requestAnimationFrame(loop); return; }

      const gctx = gc.getContext('2d')!;
      const { w: CW, h: CH } = sizeRef.current;

      gs.tick();

      // Draw recipe canvas
      gctx.save();
      gctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      gctx.fillStyle = '#f5f0eb';
      gctx.fillRect(0, 0, CW, CH);

      const currentRecipe = RECIPES[recipeIdxRef.current];

      gctx.save();
      // No rotation/zoom on recipe canvas — it stays static

      const drawFn = gs.layoutView === 2 ? drawRecipeGraph : drawRecipe;
      const result = drawFn(gctx, CW, CH, gs.hoveredStep, -1, 'overview', currentRecipe);
      gs.stepBounds = result.stepBounds;
      gs.ingredientBounds = result.ingredientBounds;
      gctx.restore();

      // Card swipe animation
      if (gs.cardSwipe.active && prevRecipeRef.current) {
        drawCardSwipeOut(gctx, CW, CH, gs.cardSwipe.progress, gs.cardSwipe.direction, prevRecipeRef.current);
      }

      // Process gesture data from webcam tab
      const msg = latestMsg.current;
      const isNewFrame = msg && msg.frameNumber > lastProcessedFrame.current;

      // ── Process one-shot events only on new gesture frames ──────────
      if (msg && isNewFrame) {
        const g = msg.gesture;
        const camW = msg.camW;
        const camH = msg.camH;

        const gx  = (g.indexTip.x / camW) * CW;
        const gy  = (g.indexTip.y / camH) * CH;

        // Only hover-highlight steps when in overview state
        if (activeStepRef.current === null && !voxelVisibleRef.current && !depthVisibleRef.current) {
          gs.hoverAt(gx, gy);
        } else {
          gs.hoveredStep = -1;
        }

        if (pinchActionCooldown.current > 0) {
          pinchActionCooldown.current--;
        }

        const interactionState = depthVisibleRef.current
          ? 'depth'
          : voxelVisibleRef.current
            ? 'voxel'
            : activeStepRef.current !== null
              ? 'step'
              : 'overview';

        // Two-hand zoom (voxel only)
        let twoHandZooming = false;
        if (msg.handCount >= 2 && voxelVisibleRef.current && msg.bothPinching) {
          const z2 = msg.twoHandZoom;
          if (z2.active && Math.abs(z2.zoomDelta) > 1.5) {
            twoHandZooming = true;
            const sensitivity = 0.004;
            const factor = 1 + z2.zoomDelta * sensitivity;
            voxelZoomRef.current = Math.max(0.3, Math.min(5, voxelZoomRef.current * factor));
            if (frameRef.current % 2 === 0) setVoxelZoom(voxelZoomRef.current);
          }
        }

        // Palm wave → exit current state or next recipe
        if (g.palmWave) {
          if (interactionState === 'step') {
            setActiveStep(null);
          } else if (interactionState === 'voxel') {
            voxelVisibleRef.current = false;
            setVoxelVisible(false);
            setVoxelGrabbed(false);
            voxelGrabbedRef.current = false;
          } else if (interactionState === 'depth') {
            depthVisibleRef.current = false;
            setDepthVisible(false);
          } else {
            const oldIdx = recipeIdxRef.current;
            const newIdx = (oldIdx + 1) % RECIPES.length;
            prevRecipeRef.current = RECIPES[oldIdx];
            recipeIdxRef.current = newIdx;
            setRecipeIdx(newIdx);
            setActiveStep(null);
            gs.startCardSwipe(-1);
          }
        }

        // Voxel state: pinch-to-rotate (skip if two-hand zooming)
        if (interactionState === 'voxel' && voxelDataRef.current && !twoHandZooming) {
          if (g.isPinching) {
            if (!voxelGrabbedRef.current) {
              voxelGrabbedRef.current = true;
              setVoxelGrabbed(true);
            }
            voxelRotRef.current.y += g.handAngleDelta * 2;
            const dy = (g.indexTip.y / camH) - 0.5;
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

        // Depth pin state: two-hand pinch to rotate + zoom
        if (interactionState === 'depth' && depthDataRef.current) {
          if (msg.handCount >= 2 && msg.bothPinching) {
            const z2 = msg.twoHandZoom;
            if (z2.active) {
              // Two-hand rotation → spin the model on Y axis
              if (Math.abs(z2.rotationDelta) > 0.001) {
                depthRYRef.current += z2.rotationDelta;
              }
              // Two-hand spread → zoom
              if (Math.abs(z2.zoomDelta) > 1.5) {
                const factor = 1 + z2.zoomDelta * 0.004;
                depthScaleRef.current = Math.max(0.3, Math.min(5, depthScaleRef.current * factor));
              }
              // Vertical position of focus point → tilt X
              const focusNY = z2.focusPt.y / camH;
              depthRXRef.current = -0.6 + (focusNY - 0.5) * Math.PI * 0.6;
            }
          } else if (g.isPinching) {
            // Single hand: hand angle drives Y rotation, index Y drives X tilt
            depthRYRef.current += g.handAngleDelta * 2;
            const dy = (g.indexTip.y / camH) - 0.5;
            depthRXRef.current = -0.6 + dy * Math.PI * 0.8;
          }

          if (frameRef.current % 2 === 0) {
            setDepthRX(depthRXRef.current);
            setDepthRY(depthRYRef.current);
            setDepthScale(depthScaleRef.current);
          }

          // Consume pinchStart so it doesn't leak to overview
          if (g.pinchStart) {
            pinchActionCooldown.current = 30;
          }
        }

        // Step state: flick to navigate
        if (interactionState === 'step') {
          const curRecipe = RECIPES[recipeIdxRef.current];
          if (g.swipe === 'left') {
            setActiveStep(prev => {
              if (prev === null) return null;
              return prev < curRecipe.steps.length - 1 ? prev + 1 : prev;
            });
          }
          if (g.swipe === 'right') {
            setActiveStep(prev => {
              if (prev === null) return null;
              return prev > 0 ? prev - 1 : prev;
            });
          }
        }

        // Overview state: all recipe gestures
        if (interactionState === 'overview') {
          let didPinchSelect = false;

          // Pinch on recipe image → activate layer pull-apart
          {
            const imgRight = CW - 16;
            const imgLeft = imgRight - PIP_W;
            const imgBottom = CH - (16 + PIP_H + 12);
            const imgTop = imgBottom - PIP_W;
            const overImage = gx >= imgLeft && gx <= imgRight && gy >= imgTop && gy <= imgBottom;

            if (g.pinchStart && overImage) {
              const recipe = RECIPES[recipeIdxRef.current];
              if (recipe.image) {
                activateDepthCard(recipe);
              }
              didPinchSelect = true;
              pinchActionCooldown.current = 30;
            }
          }

          // Pinch → always open step 1
          if (!didPinchSelect && g.pinchStart && pinchActionCooldown.current === 0) {
            setActiveStep(0);
            pinchActionCooldown.current = 30;
          }

          // L-shape rotation → toggle list/graph view
          if (g.rotate) {
            gsRef.current?.toggleLayout();
            setLayoutView(gsRef.current?.layoutView ?? 1);
          }
        }

        lastProcessedFrame.current = msg.frameNumber;
      }

      // ── Draw debug/cursor every frame using latest gesture data ─────
      if (msg) {
        const g = msg.gesture;
        const camW = msg.camW;
        const camH = msg.camH;

        const gx  = (g.indexTip.x / camW) * CW;
        const gy  = (g.indexTip.y / camH) * CH;
        const gpx = (g.pinchMidpoint.x / camW) * CW;
        const gpy = (g.pinchMidpoint.y / camH) * CH;

        const interactionState = depthVisibleRef.current
          ? 'depth'
          : voxelVisibleRef.current
            ? 'voxel'
            : activeStepRef.current !== null
              ? 'step'
              : 'overview';

        // Debug: step bounds + cursor (only in overview)
        if (interactionState === 'overview') {
          for (const b of gs.stepBounds) {
            gctx.strokeStyle = gs.hoveredStep === b.index ? 'rgba(0,200,0,0.8)' : 'rgba(255,0,0,0.4)';
            gctx.lineWidth = 2;
            gctx.strokeRect(b.x, b.y, b.w, b.h);
          }
        }

        // Debug text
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

        // Hand cursor
        drawHandCursor(gctx, { x: gx, y: gy }, g.isPinching, { x: gpx, y: gpy }, false);

        // Cursor dot overlay
        cursorPosRef.current = { x: gx, y: gy };
        if (frameRef.current % 3 === 0) {
          setCursorPos({ x: gx, y: gy });
        }
      } else if (!hasHands.current && cursorPosRef.current) {
        cursorPosRef.current = null;
        setCursorPos(null);
      }

      gctx.restore();
      frameRef.current++;
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#f5f0eb]">
      {/* Recipe canvas */}
      <canvas
        ref={graphCanvasRef}
        style={{ width: '100%', height: '100%', display: 'block' }}
      />

      {/* View toggle */}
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

      {/* Recipe indicator */}
      <div
        className="absolute z-10 font-mono text-[10px] px-3 py-1.5 rounded-md"
        style={{
          top: 16, left: 16,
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
              gsRef.current?.startCardSwipe(-1);
              setRecipeIdx(i);
              setActiveStep(null);
              voxelVisibleRef.current = false;
              setVoxelVisible(false);
              voxelGrabbedRef.current = false;
              setVoxelGrabbed(false);
              depthVisibleRef.current = false;
              setDepthVisible(false);
            }}
          />
        ))}
        <span style={{ marginLeft: 4 }}>recipe {recipeIdx + 1}/{RECIPES.length} (r)</span>
      </div>

      {/* Recipe image — click to enter layer pull-apart */}
      {RECIPES[recipeIdx].image && (
        <div
          className="absolute overflow-hidden z-10"
          style={{
            bottom: 16 + PIP_H + 12, right: 16,
            width: PIP_W, height: PIP_W,
            borderRadius: 12,
            border: '1px solid rgba(0,0,0,0.08)',
            boxShadow: '0 2px 12px rgba(0,0,0,0.1)',
            cursor: 'pointer',
          }}
          onClick={() => activateDepthCard(RECIPES[recipeIdx])}
        >
          <img
            src={RECIPES[recipeIdx].image}
            alt={RECIPES[recipeIdx].title}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        </div>
      )}

      {/* Voxel particle cloud */}
      {voxelVisible && (
        <div
          className="absolute z-15 pointer-events-none"
          style={{
            top: '50%', left: '50%',
            transform: 'translate(-50%, -50%)',
            width: '60vw', height: '60vh',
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

      {/* Depth pin 3D scene */}
      {depthVisible && depthData && RECIPES[recipeIdx].image && (
        <div
          className="absolute inset-0 z-20"
          style={{ background: 'rgba(245,240,235,0.92)', backdropFilter: 'blur(8px)', cursor: 'grab' }}
          onMouseDown={(e) => {
            const startX = e.clientX;
            const startY = e.clientY;
            const startRY = depthRYRef.current;
            const startRX = depthRXRef.current;
            const onMove = (ev: MouseEvent) => {
              const dx = ev.clientX - startX;
              const dy = ev.clientY - startY;
              depthRYRef.current = startRY + dx * 0.01;
              depthRXRef.current = startRX + dy * 0.01;
              setDepthRY(depthRYRef.current);
              setDepthRX(depthRXRef.current);
            };
            const onUp = () => {
              window.removeEventListener('mousemove', onMove);
              window.removeEventListener('mouseup', onUp);
            };
            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onUp);
          }}
        >
          <div
            className="absolute pointer-events-none"
            style={{
              top: '50%', left: '50%',
              transform: 'translate(-50%, -50%)',
              width: '90vw', height: '90vh',
            }}
          >
            <DepthPinScene
              imageSrc={RECIPES[recipeIdx].image!}
              data={depthData}
              rotationX={depthRX}
              rotationY={depthRY}
              grabbed={false}
              visible={depthVisible}
              zoom={depthScale}
            />
          </div>
          {/* Close button */}
          <button
            onClick={() => { depthVisibleRef.current = false; setDepthVisible(false); }}
            style={{
              position: 'absolute', top: 16, right: 16,
              fontFamily: 'monospace', fontSize: 11,
              color: 'rgba(0,0,0,0.3)',
              background: 'rgba(0,0,0,0.05)',
              border: '1px solid rgba(0,0,0,0.1)',
              borderRadius: 6, padding: '6px 14px',
              cursor: 'pointer', zIndex: 10,
            }}
          >
            ESC
          </button>
        </div>
      )}

      {/* Cursor dot */}
      {cursorPos && (
        <div
          className="absolute pointer-events-none"
          style={{
            zIndex: 25,
            left: cursorPos.x - 10, top: cursorPos.y - 10,
            width: 20, height: 20,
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
                width: '90%', maxWidth: 640, maxHeight: '80vh',
                background: '#faf8f5', borderRadius: 16,
                boxShadow: '0 24px 80px rgba(0,0,0,0.2)',
                overflow: 'auto', padding: '40px 44px',
              }}
              onClick={e => e.stopPropagation()}
            >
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

              <h2 style={{
                fontFamily: 'Georgia, serif', fontSize: 24, fontWeight: 700,
                color: 'rgba(0,0,0,0.8)', margin: '0 0 16px 0',
              }}>
                {step.title}
              </h2>

              <p style={{
                fontFamily: 'Georgia, serif', fontSize: 15, lineHeight: 1.7,
                color: 'rgba(0,0,0,0.55)', margin: '0 0 28px 0',
              }}>
                {step.description}
              </p>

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
                          padding: '4px 10px', borderRadius: 6,
                        }}
                      >
                        {ing}
                      </span>
                    ))}
                  </div>
                </div>
              )}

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

export default RecipeTab;
