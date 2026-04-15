import React, { useEffect, useRef, useState } from 'react';
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const Hands: any;
declare const Camera: any;
type Results = any;

import { GestureDetector, TwoHandZoom } from './gestures';
import { drawHandSkeleton } from './drawGraph';
import { CHANNEL_NAME } from './channelTypes';
import type { ChannelMessage } from './channelTypes';

const CAM_W = 1280;
const CAM_H = 720;

const WebcamTab: React.FC = () => {
  const videoRef   = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const gestRef    = useRef(new GestureDetector());
  const twoHandRef = useRef(new TwoHandZoom());
  const frameRef   = useRef(0);
  const [camOn, setCamOn] = useState(false);

  useEffect(() => {
    if (!videoRef.current || !overlayRef.current) return;

    const channel = new BroadcastChannel(CHANNEL_NAME);

    const hands = new Hands({
      locateFile: (f: string) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${f}`,
    });
    hands.setOptions({
      maxNumHands: 2,
      modelComplexity: 1,
      minDetectionConfidence: 0.6,
      minTrackingConfidence: 0.7,
    });

    console.log('[WEBCAM] MediaPipe Hands initialized, waiting for results...');

    hands.onResults((res: Results) => {
      if (frameRef.current === 0) console.log('[WEBCAM] First frame received from MediaPipe');
      const oc   = overlayRef.current!;
      const octx = oc.getContext('2d')!;

      octx.save();
      octx.clearRect(0, 0, oc.width, oc.height);

      const hands2 = res.multiHandLandmarks ?? [];

      // Two-hand zoom detection
      let twoHandZoomResult = { zoomDelta: 0, rotationDelta: 0, focusPt: { x: 0, y: 0 }, active: false };
      let bothPinching = false;

      if (hands2.length >= 2) {
        const mirrored = hands2.map((h: any) =>
          h.map((lm: any) => ({ ...lm, x: 1 - lm.x })),
        );
        bothPinching = mirrored.every((h: any) => {
          const thumb = h[4], idx = h[8];
          const dx = (thumb.x - idx.x) * CAM_W;
          const dy = (thumb.y - idx.y) * CAM_H;
          return Math.sqrt(dx * dx + dy * dy) < 80;
        });
        if (bothPinching) {
          twoHandZoomResult = twoHandRef.current.detect(mirrored, CAM_W, CAM_H);
        } else {
          twoHandRef.current.detect([], CAM_W, CAM_H);
        }
      } else {
        twoHandRef.current.detect([], CAM_W, CAM_H);
      }

      if (hands2.length > 0) {
        const rawLms = hands2[0];
        const lms = rawLms.map((lm: any) => ({ ...lm, x: 1 - lm.x }));
        const g = gestRef.current.detect(lms, CAM_W, CAM_H);

        // Draw hand skeletons
        for (const h of hands2) {
          const vizLms = h.map((lm: any) => ({
            x: lm.x * CAM_W,
            y: lm.y * CAM_H,
          }));
          drawHandSkeleton(octx, vizLms, g.isPinching);
        }

        // Draw line between two hands' pinch points (thumb-index midpoints)
        if (hands2.length >= 2) {
          const midpoints = hands2.map((h: any) => {
            const thumb = h[4], idx = h[8];
            return {
              x: ((thumb.x + idx.x) / 2) * CAM_W,
              y: ((thumb.y + idx.y) / 2) * CAM_H,
            };
          });
          octx.beginPath();
          octx.moveTo(midpoints[0].x, midpoints[0].y);
          octx.lineTo(midpoints[1].x, midpoints[1].y);
          octx.strokeStyle = bothPinching
            ? 'rgba(255, 200, 50, 0.9)'
            : 'rgba(255, 200, 50, 0.35)';
          octx.lineWidth = bothPinching ? 3 : 1.5;
          octx.setLineDash(bothPinching ? [] : [6, 4]);
          octx.stroke();
          octx.setLineDash([]);

          // Draw dots at each midpoint
          for (const pt of midpoints) {
            octx.beginPath();
            octx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
            octx.fillStyle = bothPinching
              ? 'rgba(255, 200, 50, 0.9)'
              : 'rgba(255, 200, 50, 0.4)';
            octx.fill();
          }
        }

        // Debug: L-shape thumb-index line
        {
          const rawLm = hands2[0];
          const thumbPx = { x: rawLm[4].x * CAM_W, y: rawLm[4].y * CAM_H };
          const indexPx = { x: rawLm[8].x * CAM_W, y: rawLm[8].y * CAM_H };

          const lineColor = g.isLShape
            ? 'rgba(0, 200, 100, 0.8)'
            : 'rgba(200, 80, 80, 0.3)';
          octx.beginPath();
          octx.moveTo(thumbPx.x, thumbPx.y);
          octx.lineTo(indexPx.x, indexPx.y);
          octx.strokeStyle = lineColor;
          octx.lineWidth = g.isLShape ? 3 : 1.5;
          octx.stroke();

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

        // Debug: open palm indicator
        if (g.isOpenPalm) {
          octx.fillStyle = 'rgba(100, 200, 255, 0.5)';
          octx.font = '14px monospace';
          octx.textAlign = 'left';
          octx.fillText('OPEN PALM', 10, 20);
        }

        // Debug text
        octx.font = '13px monospace';
        octx.fillStyle = 'rgba(255,255,255,0.8)';
        octx.textAlign = 'left';
        octx.fillText(
          `pinch: ${g.isPinching}  pStart: ${g.pinchStart}  palm: ${g.isOpenPalm}  rot: ${g.rotationAccum.toFixed(2)}  zoom: ${bothPinching ? 'YES' : 'no'}`,
          10, CAM_H - 40,
        );
        octx.fillText(
          `flickDy: ${g.flickDy}  swipe: ${g.swipe ?? 'none'}  L: ${g.isLShape}  hands: ${hands2.length}`,
          10, CAM_H - 20,
        );

        // Send gesture data to recipe tab
        const msg: ChannelMessage = {
          type: 'gesture-frame',
          gesture: g,
          twoHandZoom: twoHandZoomResult,
          handCount: hands2.length,
          camW: CAM_W,
          camH: CAM_H,
          frameNumber: frameRef.current,
          bothPinching,
        };
        channel.postMessage(msg);
      } else {
        // No hands
        const msg: ChannelMessage = {
          type: 'no-hands',
          frameNumber: frameRef.current,
        };
        channel.postMessage(msg);
      }

      octx.restore();
      frameRef.current++;
    });

    const cam = new Camera(videoRef.current, {
      onFrame: async () => { await hands.send({ image: videoRef.current! }); },
      width: CAM_W, height: CAM_H,
    });
    cam.start().then(() => {
      console.log('[WEBCAM] Camera started successfully');
      setCamOn(true);
    }).catch((err: any) => {
      console.error('[WEBCAM] Camera start failed:', err);
    });

    return () => {
      cam.stop();
      channel.close();
    };
  }, []);

  return (
    <div className="relative w-screen h-screen overflow-hidden" style={{ background: 'transparent' }}>
      <video
        ref={videoRef}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          display: 'block',
          transform: 'scaleX(-1)',
        }}
      />
      <canvas
        ref={overlayRef}
        width={CAM_W}
        height={CAM_H}
        className="absolute inset-0"
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: 'scaleX(-1)',
        }}
      />
      {!camOn && (
        <div className="absolute inset-0 bg-black/80 flex items-center justify-center">
          <span className="text-xs text-white/40 font-mono">loading webcam...</span>
        </div>
      )}
    </div>
  );
};

export default WebcamTab;
