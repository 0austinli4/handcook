# Handcooking Progress Tracking

## Current State (2026-04-14)

### What's Working
- [x] Webcam feed with MediaPipe Hands (maxNumHands: 2)
- [x] Hand skeleton rendering in PiP overlay (bottom-right)
- [x] Recipe list view + directed graph view (toggle with 'v')
- [x] Recipe step cards rendered on fullscreen canvas
- [x] Hand cursor (blue dot) tracks index fingertip, visible above modal
- [x] Pinch detection with hysteresis (PINCH_ON=65, PINCH_OFF=90)
- [x] Step modal opens/closes on pinch with grace period for hover timing
- [x] Flick gesture (two-finger vertical swipe) navigates steps in modal
- [x] Direction lock prevents flick recoil (opposite direction blocked ~0.75s)
- [x] Two-hand zoom (requires BOTH hands pinching to activate)
- [x] Pan via pinch-drag
- [x] **Multiple recipes** (6 recipes: napa cabbage hotpot, dan dan noodles, tomato egg stir-fry, seafood boil, steak and eggs, sea bass with wine sauce)
- [x] **Thumb-index rotation gesture** to switch between recipes
- [x] **Card-off-deck swipe animation** when switching recipes (rotates + slides off screen)
- [x] Recipe indicator dots (top-left) + keyboard 'R' to cycle
- [x] Voxel point-cloud effect on PiP
- [x] YOLO object detection via WebSocket (backend)
- [x] Keyboard fallbacks: 1-5 open steps, arrows navigate, Escape closes, R cycles recipes
- [x] **Image upload → 3D voxel object** (pixel grid rendered as Three.js instanced cubes)
- [x] **Hand gesture 3D interaction**: pinch to grab, hand rotation to rotate voxel object

### Known Issues / In Progress
- [ ] Hand gesture reliability: flick/pinch interactions still finicky
  - Flick uses vertical motion of index+middle fingertip midpoint
  - Pinch falsely triggers during two-finger flick (thumb proximity)
  - pinchSuppressed (30 frames) blocks pinch briefly after flick
  - Direction lock (45 frames / ~0.75s) blocks recoil after flick, then allows reverse
- [ ] Debug overlays still active (red/green step bounds, console.log spam)
- [ ] handmotions.md documentation is outdated
- [ ] Ingredient grab/twirl gesture not yet connected end-to-end

### Architecture
- **Frontend**: React + Vite, canvas-based rendering
  - `App.tsx` — main loop, MediaPipe integration, gesture->action mapping
  - `gestures.ts` — GestureDetector (single hand: pinch, flick, rotation) + TwoHandZoom
  - `graphSim.ts` — GraphSim state: zoom/pan/hover/step navigation + card swipe animation
  - `drawGraph.ts` — canvas drawing (list view + graph view + card swipe out)
  - `recipeData.ts` — RECIPES array (3 recipes), Recipe/RecipeStep types
  - `voxelEffect.ts` — PiP voxel point-cloud
  - `VoxelScene.tsx` — Three.js/R3F scene: image→voxel conversion + instanced mesh + hand rotation
- **Backend**: FastAPI + WebSocket, YOLOv8 object detection

### Gesture Reference
| Gesture | Detection | Action |
|---------|-----------|--------|
| Pinch (thumb+index close) | Hysteresis 65/90px + EMA | Select step (with 20-frame hover grace) |
| Flick (two fingers vertical) | dy>20, velocity>8, direction lock | Navigate steps in modal |
| L-shape rotation | L-hand pose (thumb+index out, others curled) + 45 deg rotation | Switch recipe (card-off-deck animation) |
| Two-hand pinch spread | Both hands pinching + distance delta | Zoom in/out |
| Pinch drag | Single hand pinch + movement | Pan canvas / rotate 3D voxel |

## Phase History
- Phase 1: Project skeleton, webcam feed — DONE
- Phase 2: MediaPipe hand tracking + overlay — DONE
- Phase 3: Recipe graph + hand navigation — IN PROGRESS
- Phase 4: YOLO object detection — DONE (basic)
- Phase 5: Depth + Voxel art — DONE (PiP particle effect + image→3D voxel upload)
- Phase 6: Interaction polish — IN PROGRESS
