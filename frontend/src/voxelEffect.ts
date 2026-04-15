/**
 * Point-cloud / voxel effect for objects detected via background subtraction.
 *
 * Captures a reference background frame, then on each update compares the
 * current video frame to find foreground pixels (= whatever object you're
 * holding up). Those pixels become animated voxel particles.
 */

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  g: number;
  b: number;
  life: number;
  speed: number;
  size: number;
}

const SAMPLE_STEP = 6;        // sample every Nth pixel
const MAX_PARTICLES = 3000;
const SPAWN_INTERVAL = 150;   // ms between particle batch spawns
const DIFF_THRESHOLD = 45;    // per-channel difference to count as foreground
const MIN_FG_PIXELS = 200;    // need this many foreground pixels to trigger

export class VoxelEffect {
  private particles: Particle[] = [];
  private lastSpawn = 0;

  private scratchCanvas: HTMLCanvasElement;
  private scratchCtx: CanvasRenderingContext2D;

  // Background reference frame (ImageData at camera resolution)
  private bgData: Uint8ClampedArray | null = null;
  private bgWidth = 0;
  private bgHeight = 0;
  private bgCaptureTime = 0;

  // Auto-recapture background every N seconds of no foreground
  private noFgFrames = 0;
  private readonly BG_RECAPTURE_FRAMES = 300; // ~5s at 60fps

  constructor() {
    this.scratchCanvas = document.createElement('canvas');
    this.scratchCtx = this.scratchCanvas.getContext('2d', { willReadFrequently: true })!;
  }

  /**
   * Capture the current video frame as the background reference.
   * Call this once at startup or when the scene changes.
   */
  captureBackground(video: HTMLVideoElement, camW: number, camH: number) {
    this.scratchCanvas.width = camW;
    this.scratchCanvas.height = camH;
    this.scratchCtx.drawImage(video, 0, 0, camW, camH);
    const imgData = this.scratchCtx.getImageData(0, 0, camW, camH);
    this.bgData = imgData.data;
    this.bgWidth = camW;
    this.bgHeight = camH;
    this.bgCaptureTime = Date.now();
    this.noFgFrames = 0;
  }

  /**
   * Call every frame. Compares current video to background, spawns particles
   * where foreground pixels are found.
   */
  update(
    video: HTMLVideoElement,
    camW: number,
    camH: number,
    pipW: number,
    pipH: number,
  ) {
    const now = Date.now();

    // Auto-capture background on first call or after long idle
    if (!this.bgData || (now - this.bgCaptureTime > 1000 && this.noFgFrames === 0)) {
      // Wait 2 seconds after page load before first capture
      if (!this.bgData && now - this.bgCaptureTime < 2000) {
        // Not ready yet
      } else if (!this.bgData) {
        this.captureBackground(video, camW, camH);
      }
    }

    // Spawn new particles
    if (this.bgData && now - this.lastSpawn > SPAWN_INTERVAL) {
      this.lastSpawn = now;

      // Draw current frame
      this.scratchCanvas.width = camW;
      this.scratchCanvas.height = camH;
      this.scratchCtx.drawImage(video, 0, 0, camW, camH);
      const curData = this.scratchCtx.getImageData(0, 0, camW, camH).data;

      const bg = this.bgData;
      const sx = pipW / camW;
      const sy = pipH / camH;

      let fgCount = 0;
      const newParticles: Particle[] = [];

      for (let py = 0; py < camH; py += SAMPLE_STEP) {
        for (let px = 0; px < camW; px += SAMPLE_STEP) {
          const idx = (py * camW + px) * 4;

          const dr = Math.abs(curData[idx] - bg[idx]);
          const dg = Math.abs(curData[idx + 1] - bg[idx + 1]);
          const db = Math.abs(curData[idx + 2] - bg[idx + 2]);

          // Foreground if any channel differs enough
          if (dr > DIFF_THRESHOLD || dg > DIFF_THRESHOLD || db > DIFF_THRESHOLD) {
            fgCount++;

            if (this.particles.length + newParticles.length < MAX_PARTICLES) {
              const r = curData[idx];
              const g = curData[idx + 1];
              const b = curData[idx + 2];

              // Skip very dark pixels
              if (r + g + b < 50) continue;

              // PiP space (mirrored on X)
              const pipX = pipW - px * sx;
              const pipY = py * sy;

              newParticles.push({
                x: pipX,
                y: pipY,
                z: Math.random() * 0.6,
                vx: (Math.random() - 0.5) * 0.8,
                vy: -Math.random() * 1.0 - 0.2,
                vz: (Math.random() - 0.5) * 0.02,
                r, g, b,
                life: 0,
                speed: 0.006 + Math.random() * 0.01,
                size: 2 + Math.random() * 3,
              });
            }
          }
        }
      }

      if (fgCount >= MIN_FG_PIXELS) {
        this.particles.push(...newParticles);
        this.noFgFrames = 0;
      } else {
        this.noFgFrames++;
        // Re-capture background after sustained no-foreground
        if (this.noFgFrames > this.BG_RECAPTURE_FRAMES) {
          this.captureBackground(video, camW, camH);
        }
      }
    }

    // ── Advance particles ───────────────────────────────────────────
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += p.speed;
      if (p.life >= 1) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx;
      p.y += p.vy;
      p.z += p.vz;
      p.vy -= 0.008; // gentle upward acceleration
    }
  }

  /**
   * Render particles onto the PiP overlay canvas.
   */
  draw(ctx: CanvasRenderingContext2D) {
    for (const p of this.particles) {
      const fadeIn = Math.min(p.life * 5, 1);
      const fadeOut = 1 - p.life * p.life;
      const alpha = fadeIn * fadeOut * 0.8;
      if (alpha <= 0) continue;

      const depthScale = 1 + p.z * 0.5;
      const sz = p.size * depthScale * (1 - p.life * 0.4);

      ctx.fillStyle = `rgba(${p.r},${p.g},${p.b},${alpha})`;
      ctx.fillRect(
        Math.round(p.x - sz / 2),
        Math.round(p.y - sz / 2),
        Math.ceil(sz),
        Math.ceil(sz),
      );
    }
  }

  get particleCount(): number {
    return this.particles.length;
  }

  get hasBackground(): boolean {
    return this.bgData !== null;
  }

  clear() {
    this.particles = [];
    this.bgData = null;
  }
}
