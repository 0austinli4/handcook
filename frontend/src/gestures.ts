export interface Pt { x: number; y: number }

export interface GestureResult {
  indexTip: Pt;
  pinchMidpoint: Pt;       // midpoint between thumb & index

  isPinching: boolean;
  /** True on the single frame pinch starts (off → on transition) */
  pinchStart: boolean;

  /** 'left' | 'right' | null — fires once per swipe */
  swipe: 'left' | 'right' | null;

  /** Debug: flick detector internals */
  flickDx: number;
  flickDy: number;
  flickCooldown: number;
  flickHistLen: number;
  flickArmed: boolean;
  twoFingersUp: boolean;
  recentDy: number;

  handAngle: number;
  handAngleDelta: number;

  /** Fires once when thumb-index line rotates past threshold */
  rotate: 'cw' | 'ccw' | null;
  /** Current angle of thumb→index line (radians) */
  thumbIndexAngle: number;
  /** Accumulated rotation since last fire (radians) */
  rotationAccum: number;
  /** Whether hand is in L-shape pose (thumb+index out, others curled) */
  isLShape: boolean;

  /** Fires once per open-palm side-to-side wave */
  palmWave: boolean;
  /** Whether hand is in open palm pose (all 5 fingers extended) */
  isOpenPalm: boolean;

  landmarks: Pt[];
}

/** Two-hand zoom result — computed from both hands' index fingertips */
export interface TwoHandZoomResult {
  /** Frame-to-frame delta of the distance between both index tips (positive = spreading) */
  zoomDelta: number;
  /** Frame-to-frame rotation delta of the line between both hands (radians, positive = CW) */
  rotationDelta: number;
  /** Midpoint between both index tips in camera-px */
  focusPt: Pt;
  /** Whether two hands are currently detected */
  active: boolean;
}

function dist(a: Pt, b: Pt): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function ema(prev: number, next: number, alpha: number): number {
  return prev + alpha * (next - prev);
}

export class GestureDetector {
  private smoothLandmarks: Pt[] | null = null;
  private readonly LM_ALPHA = 0.15;

  // Separate fast-smoothed distance for pinch detection (responsive)
  private pinchDist = 100;
  private pinchState = false;
  private readonly PINCH_ON  = 45;
  private readonly PINCH_OFF = 75;

  // Rotation
  private angleBuf: number[] = [];

  // Smoothed cursor positions
  private smoothIndex: Pt = { x: 0, y: 0 };
  private smoothPinchMid: Pt = { x: 0, y: 0 };
  private cursorInit = false;

  // Pinch-start detection (fires once per pinch)
  private prevPinchState = false;
  private pinchSuppressed = 0; // frames to suppress pinchStart after flick

  // Thumb-index rotation detection
  private tiAngle = 0;
  private tiAngleInit = false;
  private rotationAccum = 0;
  private rotationCooldown = 0;
  private frameCount = 0;

  // Flick detection (vertical index finger movement)
  private flickHistory: Pt[] = [];
  private flickCooldown = 0;
  private lastFlickSign = 0; // +1 or -1: direction of last flick (0 = any allowed)
  private directionLock = 0; // frames remaining where only same-direction flicks allowed

  // Open palm wave detection
  private waveHistory: number[] = []; // wrist X positions while open palm
  private waveCooldown = 0;
  private waveDirection = 0; // tracks direction changes for wave detection

  detect(
    landmarks: Array<{ x: number; y: number }>,
    canvasW: number,
    canvasH: number,
  ): GestureResult {
    // ── Smooth all 21 landmarks ───────────────────────────────────────
    const rawPx: Pt[] = landmarks.map(lm => ({
      x: lm.x * canvasW,
      y: lm.y * canvasH,
    }));

    if (!this.smoothLandmarks) {
      this.smoothLandmarks = rawPx.map(p => ({ ...p }));
    } else {
      for (let i = 0; i < rawPx.length && i < this.smoothLandmarks.length; i++) {
        this.smoothLandmarks[i].x = ema(this.smoothLandmarks[i].x, rawPx[i].x, this.LM_ALPHA);
        this.smoothLandmarks[i].y = ema(this.smoothLandmarks[i].y, rawPx[i].y, this.LM_ALPHA);
      }
    }

    const sm = this.smoothLandmarks;
    const wrist      = sm[0];
    const thumbTip   = sm[4];
    const indexTip   = sm[8];
    const middleMCP  = sm[9];

    // ── Pinch detection (fast EMA + hysteresis) ─────────────────────
    const rawThumbIndex = dist(thumbTip, indexTip);
    this.pinchDist = ema(this.pinchDist, rawThumbIndex, 0.4);
    const wasPinching = this.pinchState;
    if (this.pinchState) {
      if (this.pinchDist > this.PINCH_OFF) this.pinchState = false;
    } else {
      if (this.pinchDist < this.PINCH_ON) this.pinchState = true;
    }
    if (this.pinchSuppressed > 0) this.pinchSuppressed--;
    const pinchStart = this.pinchState && !this.prevPinchState && this.pinchSuppressed === 0;
    this.prevPinchState = this.pinchState;

    // Clear flick history on pinch start AND release so finger-to-thumb motion doesn't trigger
    if (pinchStart) {
      this.flickHistory = [];
      this.flickCooldown = 10; // short grace so pinch motion doesn't false-trigger flick
    }
    if (wasPinching && !this.pinchState) {
      this.flickHistory = [];
      this.flickCooldown = 10; // short grace after release — user needs to flick soon after opening modal
    }

    // ── Smooth cursor positions ───────────────────────────────────────
    const cursorAlpha = 0.3;
    const mid: Pt = {
      x: (thumbTip.x + indexTip.x) / 2,
      y: (thumbTip.y + indexTip.y) / 2,
    };
    if (!this.cursorInit) {
      this.smoothIndex = { ...indexTip };
      this.smoothPinchMid = { ...mid };
      this.cursorInit = true;
    } else {
      this.smoothIndex.x = ema(this.smoothIndex.x, indexTip.x, cursorAlpha);
      this.smoothIndex.y = ema(this.smoothIndex.y, indexTip.y, cursorAlpha);
      this.smoothPinchMid.x = ema(this.smoothPinchMid.x, mid.x, cursorAlpha);
      this.smoothPinchMid.y = ema(this.smoothPinchMid.y, mid.y, cursorAlpha);
    }

    // ── Hand rotation ─────────────────────────────────────────────────
    const handAngle = Math.atan2(
      middleMCP.y - wrist.y,
      middleMCP.x - wrist.x,
    );
    this.angleBuf.push(handAngle);
    if (this.angleBuf.length > 6) this.angleBuf.shift();

    let handAngleDelta = 0;
    if (this.angleBuf.length >= 2) {
      const deltas: number[] = [];
      for (let i = 1; i < this.angleBuf.length; i++) {
        deltas.push(Math.atan2(
          Math.sin(this.angleBuf[i] - this.angleBuf[i - 1]),
          Math.cos(this.angleBuf[i] - this.angleBuf[i - 1]),
        ));
      }
      handAngleDelta = deltas.reduce((a, b) => a + b, 0) / deltas.length;
    }

    // ── L-shape rotation → recipe switching ─────────────────────────────
    // Detect L-shape: thumb + index extended, other fingers curled
    const indexUp = rawPx[8].y < rawPx[5].y;        // index tip above MCP
    const thumbOut = dist(rawPx[4], rawPx[5]) > 40;  // thumb tip far from index MCP
    const middleCurled = rawPx[12].y > rawPx[9].y;   // middle tip below MCP
    const ringCurled = rawPx[16].y > rawPx[13].y;
    const pinkyCurled = rawPx[20].y > rawPx[17].y;
    const isLShape = indexUp && thumbOut && middleCurled && ringCurled && pinkyCurled
      && !this.pinchState; // not pinching — fingers forming an L, not touching

    // Angle of the line from thumb tip to index tip
    const tiAngleRaw = Math.atan2(
      indexTip.y - thumbTip.y,
      indexTip.x - thumbTip.x,
    );

    let rotate: 'cw' | 'ccw' | null = null;

    if (!this.tiAngleInit) {
      this.tiAngle = tiAngleRaw;
      this.tiAngleInit = true;
    } else {
      // Wrapped delta (handles -π/+π boundary)
      const delta = Math.atan2(
        Math.sin(tiAngleRaw - this.tiAngle),
        Math.cos(tiAngleRaw - this.tiAngle),
      );
      this.tiAngle = tiAngleRaw;

      // Only accumulate when in L-shape pose
      if (isLShape) {
        this.rotationAccum += delta;
        if (this.frameCount % 10 === 0) {
          console.log(`[ROT] L-shape active | delta:${delta.toFixed(3)} accum:${this.rotationAccum.toFixed(2)} angle:${tiAngleRaw.toFixed(2)} cd:${this.rotationCooldown}`);
        }
      } else {
        // Decay accumulator when not in L-shape so stale rotation doesn't fire
        const prevAccum = this.rotationAccum;
        this.rotationAccum *= 0.8;
        if (Math.abs(this.rotationAccum) < 0.05) this.rotationAccum = 0;
        // Log why L-shape isn't detected (every 30 frames to avoid spam)
        if (this.frameCount % 30 === 0 && (indexUp || thumbOut)) {
          console.log(`[ROT] L-shape FAIL | idxUp:${indexUp} thOut:${thumbOut} midC:${middleCurled} ringC:${ringCurled} pinkyC:${pinkyCurled} pinch:${this.pinchState} accum:${prevAccum.toFixed(2)}→${this.rotationAccum.toFixed(2)}`);
        }
      }
    }

    if (this.rotationCooldown > 0) {
      this.rotationCooldown--;
    } else if (Math.abs(this.rotationAccum) > Math.PI / 4) {
      // 45° of accumulated rotation → fire
      rotate = this.rotationAccum > 0 ? 'cw' : 'ccw';
      console.log(`[ROTATE] FIRED ${rotate} accum:${this.rotationAccum.toFixed(2)} L-shape:${isLShape}`);
      this.rotationAccum = 0;
      this.rotationCooldown = 60; // ~1s cooldown
    }

    // ── Flick detection (two-finger: index + middle, raw positions) ────
    // Track midpoint of index tip (8) and middle tip (12)
    const rawIndexTip = rawPx[8];
    const rawMiddleTip = rawPx[12];
    const flickPt: Pt = {
      x: (rawIndexTip.x + rawMiddleTip.x) / 2,
      y: (rawIndexTip.y + rawMiddleTip.y) / 2,
    };
    this.flickHistory.push(flickPt);
    if (this.flickHistory.length > 6) this.flickHistory.shift();

    // Both fingers must be extended (tips above their MCPs)
    const indexExtended = rawPx[8].y < rawPx[5].y;
    const middleExtended = rawPx[12].y < rawPx[9].y;
    const twoFingersUp = indexExtended && middleExtended;

    let swipe: 'left' | 'right' | null = null;
    let flickDx = 0;
    let flickDy = 0;
    let recentDy = 0;

    // DEBUG: log every frame so user can see what's happening
    console.log(`[FLICK-DBG] hist:${this.flickHistory.length} cd:${this.flickCooldown} dirLock:${this.directionLock} 2fin:${twoFingersUp} pinch:${this.pinchState} idx(${Math.round(rawPx[8].x)},${Math.round(rawPx[8].y)}) mid(${Math.round(rawPx[12].x)},${Math.round(rawPx[12].y)})`);

    if (this.directionLock > 0) this.directionLock--;
    if (this.flickCooldown > 0) {
      this.flickCooldown--;
      this.flickHistory = [];
    } else if (this.flickHistory.length >= 3 && twoFingersUp) {
      const oldest = this.flickHistory[0];
      const newest = this.flickHistory[this.flickHistory.length - 1];
      flickDx = newest.x - oldest.x;
      flickDy = newest.y - oldest.y;

      // Velocity check: use last 3 frames
      if (this.flickHistory.length >= 3) {
        const len = this.flickHistory.length;
        recentDy = this.flickHistory[len - 1].y - this.flickHistory[len - 3].y;
      }

      // Direction lock: if locked, only allow same direction as last flick
      const directionAllowed = this.directionLock === 0
        || Math.sign(flickDy) === this.lastFlickSign;

      if (Math.abs(flickDy) > 20
        && Math.abs(flickDy) > Math.abs(flickDx)
        && Math.abs(recentDy) > 8
        && Math.sign(recentDy) === Math.sign(flickDy)
        && directionAllowed) {
        swipe = flickDy < 0 ? 'left' : 'right';
        console.log(`[FLICK] fired ${swipe} dy:${Math.round(flickDy)} recentDy:${Math.round(recentDy)}`);
        this.flickCooldown = 20; // ~0.33s between same-direction flicks
        this.flickHistory = [];
        this.lastFlickSign = Math.sign(flickDy);
        this.directionLock = 45; // block opposite direction for ~0.75s (prevents recoil only)
        this.pinchSuppressed = 30; // brief pinch suppression (~0.5s)
      }
    }

    // ── Open palm wave detection ──────────────────────────────────────
    // Open palm: all 5 fingertips extended (above their MCPs)
    // Thumb: tip (4) far from wrist (0) horizontally
    const thumbExtended = Math.abs(rawPx[4].x - rawPx[0].x) > 50;
    const allFingersUp = indexUp && thumbExtended
      && rawPx[12].y < rawPx[9].y   // middle
      && rawPx[16].y < rawPx[13].y  // ring
      && rawPx[20].y < rawPx[17].y; // pinky
    const isOpenPalm = allFingersUp && !this.pinchState;

    let palmWave = false;
    if (this.waveCooldown > 0) {
      this.waveCooldown--;
    }

    if (isOpenPalm && this.waveCooldown === 0) {
      this.waveHistory.push(rawPx[0].x); // track wrist X
      if (this.waveHistory.length > 12) this.waveHistory.shift();

      // Detect direction change: need at least one reversal (side-to-side)
      if (this.waveHistory.length >= 6) {
        // Find peak displacement from the starting position
        const start = this.waveHistory[0];
        let maxDisp = 0;
        let reversals = 0;
        let lastSign = 0;
        for (let i = 1; i < this.waveHistory.length; i++) {
          const dx = this.waveHistory[i] - this.waveHistory[i - 1];
          const sign = Math.sign(dx);
          if (sign !== 0 && lastSign !== 0 && sign !== lastSign) {
            reversals++;
          }
          if (sign !== 0) lastSign = sign;
          maxDisp = Math.max(maxDisp, Math.abs(this.waveHistory[i] - start));
        }

        // Fire: at least 1 direction reversal + enough displacement
        if (reversals >= 1 && maxDisp > 60) {
          palmWave = true;
          console.log(`[WAVE] fired! reversals:${reversals} maxDisp:${Math.round(maxDisp)}`);
          this.waveHistory = [];
          this.waveCooldown = 60; // ~1s cooldown
        }
      }
    } else if (!isOpenPalm) {
      // Decay history when not in open palm (keep a few frames for grace)
      if (this.waveHistory.length > 0) {
        this.waveHistory = this.waveHistory.slice(-3);
      }
    }

    this.frameCount++;

    return {
      indexTip: { ...this.smoothIndex },
      pinchMidpoint: { ...this.smoothPinchMid },
      isPinching: this.pinchState,
      pinchStart,
      swipe,
      flickDx: Math.round(flickDx),
      flickDy: Math.round(flickDy),
      flickCooldown: this.flickCooldown,
      flickHistLen: this.flickHistory.length,
      flickArmed: this.directionLock === 0,
      twoFingersUp,
      recentDy: Math.round(recentDy),
      handAngle,
      handAngleDelta,
      rotate,
      thumbIndexAngle: tiAngleRaw,
      rotationAccum: this.rotationAccum,
      isLShape,
      palmWave,
      isOpenPalm,
      landmarks: sm.map(p => ({ ...p })),
    };
  }

  reset() {
    this.smoothLandmarks = null;
    this.angleBuf = [];
    this.cursorInit = false;
    this.pinchDist = 100;
    this.pinchState = false;
    this.prevPinchState = false;
    this.pinchSuppressed = 0;
    this.flickHistory = [];
    this.flickCooldown = 0;
    this.lastFlickSign = 0;
    this.directionLock = 0;
    this.tiAngle = 0;
    this.tiAngleInit = false;
    this.rotationAccum = 0;
    this.rotationCooldown = 0;
    this.waveHistory = [];
    this.waveCooldown = 0;
    this.waveDirection = 0;
  }
}

/**
 * Two-hand zoom: measures the distance between the index fingertips
 * of both hands. Spreading hands apart = zoom in, bringing together = zoom out.
 */
export class TwoHandZoom {
  private smoothDist = 0;
  private prevDist = 0;
  private smoothAngle = 0;
  private prevAngle = 0;
  private wasActive = false;

  /**
   * Call each frame with both hands' landmarks (already mirrored + in px).
   * Returns null if fewer than 2 hands detected.
   */
  detect(
    allHandLandmarks: Array<Array<{ x: number; y: number }>>,
    canvasW: number,
    canvasH: number,
  ): TwoHandZoomResult {
    if (allHandLandmarks.length < 2) {
      // Reset when we lose a hand so there's no stale delta on re-entry
      if (this.wasActive) {
        this.wasActive = false;
        this.smoothDist = 0;
        this.prevDist = 0;
        this.smoothAngle = 0;
        this.prevAngle = 0;
      }
      return { zoomDelta: 0, rotationDelta: 0, focusPt: { x: 0, y: 0 }, active: false };
    }

    // Index tips (landmark 8) of each hand, in camera-px
    const a: Pt = {
      x: allHandLandmarks[0][8].x * canvasW,
      y: allHandLandmarks[0][8].y * canvasH,
    };
    const b: Pt = {
      x: allHandLandmarks[1][8].x * canvasW,
      y: allHandLandmarks[1][8].y * canvasH,
    };

    const rawDist = dist(a, b);
    const focusPt: Pt = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };

    // Angle of the line between the two hands
    const rawAngle = Math.atan2(b.y - a.y, b.x - a.x);

    if (!this.wasActive) {
      // First frame with two hands — seed, no delta yet
      this.smoothDist = rawDist;
      this.prevDist = rawDist;
      this.smoothAngle = rawAngle;
      this.prevAngle = rawAngle;
      this.wasActive = true;
      return { zoomDelta: 0, rotationDelta: 0, focusPt, active: true };
    }

    this.smoothDist = ema(this.smoothDist, rawDist, 0.15);
    const zoomDelta = this.smoothDist - this.prevDist;
    this.prevDist = this.smoothDist;

    // Smooth the angle (unwrap to avoid ±π discontinuity)
    const angleDiff = Math.atan2(
      Math.sin(rawAngle - this.smoothAngle),
      Math.cos(rawAngle - this.smoothAngle),
    );
    this.smoothAngle += angleDiff * 0.15;
    const rotationDelta = Math.atan2(
      Math.sin(this.smoothAngle - this.prevAngle),
      Math.cos(this.smoothAngle - this.prevAngle),
    );
    this.prevAngle = this.smoothAngle;

    return { zoomDelta, rotationDelta, focusPt, active: true };
  }
}
