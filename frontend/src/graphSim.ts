// Step count is passed into methods that need it

export type ViewMode = 'overview' | 'step';

export interface StepBound {
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface IngredientBound {
  stepIndex: number;
  ingredientIndex: number;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GrabbedIngredient {
  stepIndex: number;
  ingredientIndex: number;
  text: string;
  originX: number;
  originY: number;
}

export type LayoutView = 1 | 2;  // 1 = list, 2 = directed graph

export class GraphSim {
  /** -1 = overview, 0..N = step index */
  recipePosition = -1;
  hoveredStep = -1;

  /** 1 = list view, 2 = directed graph view */
  layoutView: LayoutView = 1;

  zoom = 1;
  panX = 0;
  panY = 0;
  rotation = 0;
  private tZoom = 1;
  private tPanX = 0;
  private tPanY = 0;
  private tRotation = 0;

  // Spread-based zoom
  private baseZoom = 1;
  private basePanX = 0;
  private basePanY = 0;

  /** Updated by draw pass each frame */
  stepBounds: StepBound[] = [];
  ingredientBounds: IngredientBound[] = [];

  /** Grabbed ingredient for twirl */
  grabbedIngredient: GrabbedIngredient | null = null;
  twirlAngle = 0;
  grabStartMs = 0;

  /** 3D card-flip animation when entering a step */
  cardFlip = {
    active: false,
    progress: 0,       // 0→1
    stepIndex: -1,
    /** world-space origin of the card before flip */
    originX: 0, originY: 0, originW: 0, originH: 0,
  };
  private flipStartMs = 0;
  private readonly FLIP_DURATION = 700; // ms

  /** Card-off-deck animation for recipe switching */
  cardSwipe = {
    active: false,
    progress: 0,       // 0→1
    direction: 1 as 1 | -1,  // 1 = swipe right (next), -1 = swipe left (prev)
  };
  private swipeStartMs = 0;
  private readonly SWIPE_DURATION = 500; // ms

  private canvasW: number;
  private canvasH: number;

  constructor(canvasW: number, canvasH: number) {
    this.canvasW = canvasW;
    this.canvasH = canvasH;
  }

  get mode(): ViewMode {
    return this.recipePosition === -1 ? 'overview' : 'step';
  }

  get selectedStep(): number {
    return this.recipePosition;
  }

  resize(w: number, h: number) {
    this.canvasW = w;
    this.canvasH = h;
  }

  toggleLayout() {
    this.layoutView = this.layoutView === 1 ? 2 : 1;
    this.recipePosition = -1;
    this.goOverview();
  }

  /** Smooth animation each frame */
  tick() {
    const ease = 0.08;
    this.zoom += (this.tZoom - this.zoom) * ease;
    this.panX += (this.tPanX - this.panX) * ease;
    this.panY += (this.tPanY - this.panY) * ease;
    this.rotation += (this.tRotation - this.rotation) * ease;

    // Card flip animation
    if (this.cardFlip.active) {
      const elapsed = Date.now() - this.flipStartMs;
      const t = Math.min(elapsed / this.FLIP_DURATION, 1);
      // Ease-out cubic
      this.cardFlip.progress = 1 - Math.pow(1 - t, 3);
      if (t >= 1) {
        this.cardFlip.active = false;
        this.cardFlip.progress = 1;
      }
    }

    // Card swipe-off-deck animation
    if (this.cardSwipe.active) {
      const elapsed = Date.now() - this.swipeStartMs;
      const t = Math.min(elapsed / this.SWIPE_DURATION, 1);
      // Ease-in-out cubic
      this.cardSwipe.progress = t < 0.5
        ? 4 * t * t * t
        : 1 - Math.pow(-2 * t + 2, 3) / 2;
      if (t >= 1) {
        this.cardSwipe.active = false;
        this.cardSwipe.progress = 1;
      }
    }
  }

  toWorld(sx: number, sy: number): { x: number; y: number } {
    // Undo rotation around canvas center, then undo pan+zoom
    const cx = this.canvasW / 2;
    const cy = this.canvasH / 2;
    const cos = Math.cos(-this.rotation);
    const sin = Math.sin(-this.rotation);
    const dx = sx - cx;
    const dy = sy - cy;
    const rx = dx * cos - dy * sin + cx;
    const ry = dx * sin + dy * cos + cy;
    return {
      x: (rx - this.panX) / this.zoom,
      y: (ry - this.panY) / this.zoom,
    };
  }

  // ── Navigation (swipe-driven) ───────────────────────────────────────

  /** Swipe left → advance: overview → step1 → step2 → ... */
  advanceStep(stepCount: number) {
    if (this.recipePosition < stepCount - 1) {
      this.recipePosition++;
      this.zoomToCurrentStep();
    }
  }

  /** Jump directly to a specific step */
  goToStep(n: number, stepCount: number) {
    if (n < 0 || n >= stepCount) return;
    this.recipePosition = n;
    this.zoomToCurrentStep();
  }

  /** Enter a step with 3D card-flip animation */
  enterStepWithSpin(stepIndex: number, stepCount: number) {
    if (stepIndex < 0 || stepIndex >= stepCount) return;

    // Capture the card's current world-space bounds before we change anything
    const b = this.stepBounds[stepIndex];
    if (b) {
      this.cardFlip.originX = b.x;
      this.cardFlip.originY = b.y;
      this.cardFlip.originW = b.w;
      this.cardFlip.originH = b.h;
    }

    this.cardFlip.active = true;
    this.cardFlip.progress = 0;
    this.cardFlip.stepIndex = stepIndex;
    this.flipStartMs = Date.now();

    this.recipePosition = stepIndex;
    this.zoomToCurrentStep();
  }

  /** Swipe right → retreat: ... → step1 → overview */
  retreatStep() {
    if (this.recipePosition > -1) {
      this.recipePosition--;
      if (this.recipePosition === -1) {
        this.goOverview();
      } else {
        this.zoomToCurrentStep();
      }
    }
  }

  private zoomToCurrentStep() {
    const b = this.stepBounds[this.recipePosition];
    if (!b) return;

    const padX = 80;
    const padY = 60;
    const scaleW = (this.canvasW - padX * 2) / b.w;
    const scaleH = (this.canvasH - padY * 2) / b.h;
    const z = Math.min(scaleW, scaleH, 3.5);

    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;

    this.baseZoom = z;
    this.basePanX = this.canvasW / 2 - cx * z;
    this.basePanY = this.canvasH / 2 - cy * z;
    this.tZoom = z;
    this.tPanX = this.basePanX;
    this.tPanY = this.basePanY;
  }

  private goOverview() {
    this.recipePosition = -1;
    this.baseZoom = 1;
    this.basePanX = 0;
    this.basePanY = 0;
    this.tZoom = 1;
    this.tPanX = 0;
    this.tPanY = 0;
    this.tRotation = 0;
  }

  /** Start the card-off-deck swipe animation */
  startCardSwipe(direction: 1 | -1) {
    this.cardSwipe.active = true;
    this.cardSwipe.progress = 0;
    this.cardSwipe.direction = direction;
    this.swipeStartMs = Date.now();
    // Reset pan/zoom to overview for the incoming recipe
    this.goOverview();
  }

  // ── Zoom (motion-based: spreading fingers apart / together) ──────

  /** Apply incremental zoom from thumb-index spread motion.
   *  delta > 0 = fingers spreading (zoom in), delta < 0 = zoom out.
   *  focusX/focusY = screen-space point to zoom toward. */
  applyZoomDelta(delta: number, focusX: number, focusY: number) {
    // Convert px of finger movement to a zoom multiplier
    const sensitivity = 0.004;
    const factor = 1 + delta * sensitivity;
    const oldZoom = this.tZoom;
    const newZoom = Math.max(0.3, Math.min(5, oldZoom * factor));

    // Zoom toward the focus point
    this.tPanX = focusX - (focusX - this.tPanX) * (newZoom / oldZoom);
    this.tPanY = focusY - (focusY - this.tPanY) * (newZoom / oldZoom);
    this.tZoom = newZoom;
  }

  // ── Rotation (two-hand twist) ───────────────────────────────────────

  /** Apply incremental rotation from two-hand gesture (radians). */
  applyRotationDelta(delta: number) {
    this.tRotation += delta;
  }

  // ── Pan (pinch + drag) ─────────────────────────────────────────────

  /** Apply incremental pan from pinch-drag gesture (screen-space px). */
  applyPanDelta(dx: number, dy: number) {
    // Map camera-space movement to screen-space (camera is mirrored on X)
    this.tPanX += dx;
    this.tPanY += dy;
  }

  // ── Hover ───────────────────────────────────────────────────────────

  hoverAt(sx: number, sy: number) {
    if (this.mode === 'step') { this.hoveredStep = -1; return; }
    const { x, y } = this.toWorld(sx, sy);
    this.hoveredStep = -1;
    for (const b of this.stepBounds) {
      if (x >= b.x - 4 && x <= b.x + b.w + 4 &&
          y >= b.y - 4 && y <= b.y + b.h + 4) {
        this.hoveredStep = b.index;
        return;
      }
    }
  }

  // ── Ingredient grab ─────────────────────────────────────────────────

  tryGrabIngredient(sx: number, sy: number): boolean {
    const { x, y } = this.toWorld(sx, sy);
    for (const b of this.ingredientBounds) {
      if (x >= b.x - 4 && x <= b.x + b.w + 4 &&
          y >= b.y - 4 && y <= b.y + b.h + 4) {
        this.grabbedIngredient = {
          stepIndex: b.stepIndex,
          ingredientIndex: b.ingredientIndex,
          text: b.text,
          originX: b.x + b.w / 2,
          originY: b.y + b.h / 2,
        };
        this.twirlAngle = 0;
        this.grabStartMs = Date.now();
        return true;
      }
    }
    return false;
  }

  releaseIngredient() {
    this.grabbedIngredient = null;
    this.twirlAngle = 0;
  }
}
