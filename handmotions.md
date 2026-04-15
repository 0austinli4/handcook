# Hand Motions — computerspoon

## Tracking

Up to two hands tracked via MediaPipe Hands (21 landmarks per hand, `modelComplexity: 1`, `minDetectionConfidence: 0.6`, `minTrackingConfidence: 0.7`).
All 21 landmarks are smoothed with exponential moving average (alpha 0.15) to eliminate jitter.
Camera is CSS-mirrored; landmarks are x-flipped before gesture processing so coordinates match the mirrored view.

Two-tab architecture: WebcamTab runs MediaPipe and sends gesture data to RecipeTab via BroadcastChannel (`'handcooking'`). RecipeTab processes gestures in its 60fps render loop.

Key landmarks used:
- `0` wrist
- `4` thumb tip
- `5` index MCP
- `8` index tip
- `9` middle finger MCP
- `12` middle finger tip
- `13` ring MCP
- `16` ring tip
- `17` pinky MCP
- `20` pinky tip

---

## Interaction States

The app has three states that gate which gestures are active:

| State | Description | Entry | Exit |
|-------|-------------|-------|------|
| **Overview** | Recipe steps visible, cursor hovers over steps | Default / palm wave from step | Pinch (→ step), palm wave (→ next recipe) |
| **Step** | Modal showing step detail | Pinch in overview | Palm wave, Escape key |
| **Voxel** | 3D particle cloud of recipe image | Pinch on recipe image | Palm wave, Escape key |

---

## One-Hand Gestures

### 1. Point / Hover

**Hand shape:** Open hand, index finger extended.
**Detection:** Index tip position (landmark 8), EMA-smoothed (alpha 0.3).
**Action:** Moves a crosshair cursor on the recipe canvas. Highlights recipe steps when hovering over them. Only active in overview state (disabled during step modal and voxel view).
**Visual:** Four-armed crosshair (+) centered on the index fingertip, plus a blue dot overlay.

### 2. Pinch → Select / Pan

**Hand shape:** Thumb tip touches index tip.
**Detection:** Smoothed thumb-index distance (EMA alpha 0.4). Hysteresis thresholds: enters pinch at < 45px, exits at > 75px (30px dead zone prevents flicker).
**Action (overview):** `pinchStart` (off→on transition) opens step 1 modal. If pinching over the recipe image, activates voxel view instead. 30-frame cooldown between pinch actions.
**Action (voxel):** While pinching, hand angle delta rotates the 3D model. Vertical hand position controls tilt. Releasing the pinch keeps the rotation.
**Visual:** Cursor changes to circle when pinching. Pinch midpoint (thumb-index average) is tracked for cursor position.

### 3. Two-Finger Flick (Step Navigation)

**Hand shape:** Index and middle fingers extended upward, quick vertical flick.
**Detection:** Tracks midpoint of index tip (8) and middle tip (12) over 6 frames using raw positions. Both fingers must be extended (tips above MCPs). Fires when vertical displacement > 20px, dominates horizontal motion, and recent velocity (last 3 frames) > 8px in the same direction. 20-frame cooldown (~0.33s). Direction lock: opposite direction blocked for 45 frames (~0.75s) to prevent recoil false-triggers.
**Action (step):** Flick down → next step. Flick up → previous step.
**Visual:** Debug text shows flick state (dy, cooldown, armed status).

### 4. L-Shape Rotation (View Toggle)

**Hand shape:** Thumb and index finger extended forming an "L", middle/ring/pinky curled.
**Detection:** Checks: index tip above index MCP, thumb tip > 40px from index MCP, middle/ring/pinky tips below their MCPs, not pinching. While in L-shape, accumulates the angular delta of the thumb→index line (EMA-smoothed). Fires at ±π/4 (45°) accumulated rotation. 60-frame cooldown (~1s). Accumulator decays (×0.8 per frame) when L-shape is lost.
**Action (overview):** Toggles between list view and directed graph view.
**Visual:** Green line between thumb and index tips when L-shape detected, red when not. Arc indicator shows accumulated rotation. Labels "T" and "I" on thumb/index tips.

### 5. Open Palm Wave (Exit / Next Recipe)

**Hand shape:** All 5 fingers extended, side-to-side wave.
**Detection:** All fingertips above their MCPs, thumb extended (tip > 50px from wrist horizontally), not pinching. Tracks wrist X over 12 frames. Fires when at least 1 direction reversal detected and peak displacement > 60px. 60-frame cooldown (~1s).
**Action:** Context-dependent:
- **Step state** → closes modal, returns to overview
- **Voxel state** → closes voxel, returns to overview
- **Overview** → switches to next recipe (with card-swipe animation)
**Visual:** "OPEN PALM" text indicator on webcam overlay when palm is detected.

---

## Two-Hand Gestures

Both hands must be detected and both pinching (thumb-index distance < 80px each) for two-hand gestures to activate. These gestures are processed simultaneously.

### 6. Two-Hand Zoom

**Hand shape:** Both hands pinching, move hands apart (zoom in) or together (zoom out).
**Detection:** Distance between both hands' index tips (landmark 8), smoothed with EMA (alpha 0.15). Frame-to-frame delta must exceed 1.5px dead zone. Sensitivity: 0.004 (px → zoom multiplier).
**Action (overview):** Zoom toward/away from the midpoint between both hands. Range: 0.3x – 5.0x.
**Action (voxel):** Scales the 3D particle cloud. Range: 0.3x – 5.0x.
**Visual:** Golden line between both hands' pinch midpoints (solid when both pinching, dashed when not). Dots at each midpoint.

### 7. Two-Hand Rotation

**Hand shape:** Both hands pinching, twist/rotate the line between hands.
**Detection:** Angle of the line between both hands' index tips, smoothed with EMA (alpha 0.15). Frame-to-frame angular delta (handles ±π wrap). Dead zone: 0.001 radians.
**Action (overview):** Rotates the entire recipe canvas around its center. Rotation persists and smoothly animates (lerp ease 0.08). Resets when returning to overview from navigation.
**Visual:** Same golden line as zoom — rotation is visible as the line tilts.

---

## Coordinate Pipeline

```
MediaPipe landmarks (normalized 0-1)
  → x-flip for mirror compensation (x = 1 - x)
  → scale to camera pixels (1280×720)
  → EMA smoothing (all 21 points, alpha 0.15)
  → gesture detection (pinch, flick, L-rotation, palm wave)
  → BroadcastChannel to RecipeTab
  → map to screen space (camera px → window px)
  → screen-to-world transform for hit-testing (accounts for zoom + pan + rotation)
```

---

## Smoothing Details

| Signal | Method | Alpha / Window |
|--------|--------|----------------|
| All 21 landmarks | EMA | 0.15 |
| Cursor position (index tip, pinch midpoint) | EMA | 0.30 |
| Thumb-index distance (pinch detection) | EMA + hysteresis (45/75px) | 0.40 |
| Hand angle delta | 6-frame rolling average | — |
| Two-finger flick velocity | 6-frame displacement (raw positions) | — |
| Two-hand zoom distance | EMA | 0.15 |
| Two-hand rotation angle | EMA | 0.15 |
| Zoom/pan/rotation animation | Lerp per frame | 0.08 |

---

## Conflict Resolution

Gestures are prioritized and gated by interaction state:

1. **Two-hand gestures** (zoom + rotation) take priority when both hands detected and both pinching. Single-hand pan is suppressed.
2. **Pinch** (thumb+index < 45px) → in overview triggers step entry; in voxel triggers grab-rotate. Suppresses hover and flick.
3. **Flick** (two-finger vertical) → only fires in step state. 30-frame pinch suppression after flick to prevent false pinch. Direction lock prevents recoil (45 frames).
4. **L-shape rotation** → requires not pinching (L-shape and pinch are mutually exclusive hand poses). Only in overview.
5. **Palm wave** → requires all fingers extended (incompatible with pinch). Active in all states.
6. **Hover** → only in overview state, only when not pinching.

Physical hand constraints prevent most conflicts — you can't pinch and extend all fingers simultaneously. Cooldown timers prevent rapid re-firing.

---

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `1`–`5` | Jump to step N |
| `Escape` | Return to overview / close voxel |
| `V` | Toggle list / directed graph layout |
| `R` | Next recipe |
| `←` / `→` | Previous / next step (when in step modal) |
