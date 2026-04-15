import type { Recipe } from './recipeData';
import type { Pt } from './gestures';
import type { ViewMode, StepBound, IngredientBound, GrabbedIngredient } from './graphSim';

// ── Image cache ─────────────────────────────────────────────────────────────

const imageCache = new Map<string, HTMLImageElement>();

function getCachedImage(src: string): HTMLImageElement | null {
  if (imageCache.has(src)) {
    const img = imageCache.get(src)!;
    return img.complete && img.naturalWidth > 0 ? img : null;
  }
  const img = new Image();
  img.src = src;
  imageCache.set(src, img);
  return null; // not loaded yet
}

// ── Text wrapping ───────────────────────────────────────────────────────────

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ── Main recipe draw ────────────────────────────────────────────────────────

export interface DrawResult {
  stepBounds: StepBound[];
  ingredientBounds: IngredientBound[];
}

export function drawRecipe(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  _canvasH: number,
  hoveredStep: number,
  selectedStep: number,
  mode: ViewMode,
  recipe: Recipe,
): DrawResult {
  ctx.save();
  ctx.lineCap = 'round';

  const margin = 40;
  const contentW = Math.min(canvasW - margin * 2, 960);
  const left = margin;
  let y = 48;

  const ingredientBounds: IngredientBound[] = [];

  // ── Title ─────────────────────────────────────────────────────────────
  ctx.fillStyle    = 'rgba(0,0,0,0.85)';
  ctx.font         = 'bold 34px Georgia, serif';
  ctx.textAlign    = 'left';
  ctx.textBaseline = 'top';

  const titleLines = wrapText(ctx, recipe.title, contentW);
  for (const line of titleLines) {
    ctx.fillText(line, left, y);
    y += 40;
  }
  y += 8;

  // ── Flavor profile (left) + description (right) ──────────────────────

  const flavorX = left;
  const flavorW = 180;
  const descX = left + flavorW + 40;
  const descW = contentW - flavorW - 40;

  const flavorY = y;
  drawFlavorProfile(ctx, flavorX, flavorY, recipe);

  let dy = flavorY;

  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.font      = 'italic 11px Georgia, serif';
  ctx.fillText(`by ${recipe.author}`, descX, dy);
  dy += 18;

  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.font      = '12px Georgia, serif';
  const descLines = wrapText(ctx, recipe.description, descW);
  for (const line of descLines) {
    ctx.fillText(line, descX, dy);
    dy += 16;
  }
  dy += 10;

  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.font      = '10px monospace';
  const ingStr = recipe.allIngredients.join('  \u00b7  ');
  const ingLines = wrapText(ctx, ingStr, descW);
  for (const line of ingLines) {
    ctx.fillText(line, descX, dy);
    dy += 14;
  }

  y = Math.max(flavorY + 170, dy) + 8;

  // ── Recently used in ─────────────────────────────────────────────────

  if (recipe.recentlyUsedIn) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.font      = '9px monospace';
    ctx.fillText('RECENTLY USED IN', left, y);
    y += 14;
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.font      = 'italic 12px Georgia, serif';
    ctx.fillText(recipe.recentlyUsedIn, left, y);
    y += 24;
  }

  // ── Steps ─────────────────────────────────────────────────────────────

  const stepBounds: StepBound[] = [];

  for (let i = 0; i < recipe.steps.length; i++) {
    const step = recipe.steps[i];
    const stepY = y;
    const isHover = mode === 'overview' && hoveredStep === i;
    const isSel   = mode === 'step' && selectedStep === i;

    // Step number + title
    ctx.fillStyle    = `rgba(0,0,0,${isHover || isSel ? 0.5 : 0.35})`;
    ctx.font         = '13px monospace';
    ctx.textBaseline = 'top';
    ctx.textAlign    = 'left';
    ctx.fillText(String(step.number), left, y);

    ctx.fillStyle = `rgba(0,0,0,${isHover || isSel ? 0.85 : 0.7})`;
    ctx.font      = 'bold 13px Georgia, serif';
    ctx.fillText(step.title, left + 24, y);

    if (step.time) {
      ctx.fillStyle = `rgba(0,0,0,${isHover ? 0.35 : 0.2})`;
      ctx.font      = '11px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(step.time, left + contentW, y + 1);
      ctx.textAlign = 'left';
    }

    y += 18;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(left + contentW, y);
    ctx.strokeStyle = `rgba(0,0,0,${isHover || isSel ? 0.1 : 0.06})`;
    ctx.lineWidth   = 0.5;
    ctx.stroke();
    y += 6;

    // Description
    ctx.fillStyle = `rgba(0,0,0,${isHover || isSel ? 0.6 : 0.45})`;
    ctx.font      = '11px Georgia, serif';
    const dLines  = wrapText(ctx, step.description, contentW);
    for (const line of dLines) {
      ctx.fillText(line, left, y);
      y += 15;
    }
    y += 4;

    // Step ingredients — render individually for hit-testing
    if (step.ingredients.length > 0) {
      ctx.font = '9.5px monospace';
      let ix = left + 8;
      const iy = y;

      for (let j = 0; j < step.ingredients.length; j++) {
        const ing = step.ingredients[j];
        const tw  = ctx.measureText(ing).width;

        // Wrap to next line if needed
        if (ix + tw > left + contentW - 8 && ix > left + 8) {
          ix = left + 8;
          y += 13;
        }

        ctx.fillStyle = `rgba(0,0,0,${isHover || isSel ? 0.35 : 0.22})`;
        ctx.fillText(ing, ix, y);

        ingredientBounds.push({
          stepIndex: i,
          ingredientIndex: j,
          text: ing,
          x: ix - 2,
          y: y - 2,
          w: tw + 4,
          h: 13,
        });

        ix += tw + 20;
      }
      y = Math.max(y, iy) + 13;
    }

    const stepH = y - stepY;

    // Background highlight
    if (isHover) {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = 'rgba(0,0,0,0.025)';
      ctx.fillRect(left - 8, stepY - 4, contentW + 16, stepH + 8);
      ctx.restore();
    }

    stepBounds.push({ index: i, x: left - 8, y: stepY - 4, w: contentW + 16, h: stepH + 8 });
    y += 14;
  }

  ctx.restore();
  return { stepBounds, ingredientBounds };
}

// ── Directed graph view (View 2) ────────────────────────────────────────────

interface GraphNode {
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export function drawRecipeGraph(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  _canvasH: number,
  hoveredStep: number,
  selectedStep: number,
  mode: ViewMode,
  recipe: Recipe,
): DrawResult {
  ctx.save();
  ctx.lineCap = 'round';

  const margin = 40;
  const contentW = Math.min(canvasW - margin * 2, 960);
  const left = margin;
  let y = 48;

  const ingredientBounds: IngredientBound[] = [];

  // ── Title (same as view 1) ───────────────────────────────────────────
  ctx.fillStyle    = 'rgba(0,0,0,0.85)';
  ctx.font         = 'bold 34px Georgia, serif';
  ctx.textAlign    = 'left';
  ctx.textBaseline = 'top';

  const titleLines = wrapText(ctx, recipe.title, contentW);
  for (const line of titleLines) {
    ctx.fillText(line, left, y);
    y += 40;
  }
  y += 8;

  // ── Flavor profile (left) + description (right) ─────────────────────
  const flavorX = left;
  const flavorW = 180;
  const descX = left + flavorW + 40;
  const descW = contentW - flavorW - 40;

  const flavorY = y;
  drawFlavorProfile(ctx, flavorX, flavorY, recipe);

  let dy = flavorY;
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.font      = 'italic 11px Georgia, serif';
  ctx.fillText(`by ${recipe.author}`, descX, dy);
  dy += 18;

  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.font      = '12px Georgia, serif';
  const descLines = wrapText(ctx, recipe.description, descW);
  for (const line of descLines) {
    ctx.fillText(line, descX, dy);
    dy += 16;
  }

  y = Math.max(flavorY + 170, dy) + 30;

  // ── Directed graph of steps ──────────────────────────────────────────

  const nodeW = 200;
  const nodeH = 120;
  const gapX = 60;
  const gapY = 50;

  // Layout: staggered 2-row flow
  // Row 0: steps 0, 2, 4   Row 1: steps 1, 3
  const graphStartX = left;
  const graphStartY = y;
  const nodes: GraphNode[] = [];

  for (let i = 0; i < recipe.steps.length; i++) {
    const row = i % 2;
    const col = Math.floor(i / 2);
    const nx = graphStartX + col * (nodeW + gapX) + (row === 1 ? (nodeW + gapX) / 2 : 0);
    const ny = graphStartY + row * (nodeH + gapY);
    nodes.push({ index: i, x: nx, y: ny, w: nodeW, h: nodeH });
  }

  // Draw edges first (behind nodes)
  ctx.lineWidth = 1.5;
  for (let i = 0; i < nodes.length - 1; i++) {
    const from = nodes[i];
    const to = nodes[i + 1];

    // Find best connection points
    const fromCx = from.x + from.w / 2;
    const fromCy = from.y + from.h / 2;
    const toCx = to.x + to.w / 2;
    const toCy = to.y + to.h / 2;

    // Determine exit/entry edges
    let x1: number, y1: number, x2: number, y2: number;

    if (to.y > from.y) {
      // Going down: exit bottom, enter top
      x1 = fromCx;
      y1 = from.y + from.h;
      x2 = toCx;
      y2 = to.y;
    } else if (to.y < from.y) {
      // Going up: exit top-right, enter left
      x1 = from.x + from.w;
      y1 = fromCy;
      x2 = to.x;
      y2 = toCy;
    } else {
      // Same row: exit right, enter left
      x1 = from.x + from.w;
      y1 = fromCy;
      x2 = to.x;
      y2 = toCy;
    }

    // Draw curved arrow
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;
    const isActive = selectedStep >= from.index && selectedStep >= 0;
    ctx.strokeStyle = isActive ? 'rgba(0,0,0,0.35)' : 'rgba(0,0,0,0.12)';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(midX, midY, x2, y2);
    ctx.stroke();

    // Arrowhead
    const angle = Math.atan2(y2 - midY, x2 - midX);
    const arrLen = 8;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - arrLen * Math.cos(angle - 0.35), y2 - arrLen * Math.sin(angle - 0.35));
    ctx.lineTo(x2 - arrLen * Math.cos(angle + 0.35), y2 - arrLen * Math.sin(angle + 0.35));
    ctx.closePath();
    ctx.fill();
  }

  // Draw nodes
  const stepBounds: StepBound[] = [];

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const step = recipe.steps[i];
    const isHover = mode === 'overview' && hoveredStep === i;
    const isSel   = mode === 'step' && selectedStep === i;

    // Node background
    ctx.fillStyle = isHover || isSel
      ? 'rgba(0,0,0,0.05)'
      : 'rgba(255,255,255,0.6)';
    roundRect(ctx, node.x, node.y, node.w, node.h, 8);
    ctx.fill();

    // Node border
    ctx.strokeStyle = isHover || isSel ? 'rgba(0,0,0,0.25)' : 'rgba(0,0,0,0.08)';
    ctx.lineWidth   = isHover || isSel ? 1.2 : 0.8;
    roundRect(ctx, node.x, node.y, node.w, node.h, 8);
    ctx.stroke();

    // Step number badge
    const badgeR = 12;
    const badgeX = node.x + 16;
    const badgeY = node.y + 16;
    ctx.beginPath();
    ctx.arc(badgeX, badgeY, badgeR, 0, Math.PI * 2);
    ctx.fillStyle = isHover || isSel ? 'rgba(0,0,0,0.6)' : 'rgba(0,0,0,0.15)';
    ctx.fill();
    ctx.fillStyle = isHover || isSel ? '#fff' : 'rgba(0,0,0,0.6)';
    ctx.font         = 'bold 11px monospace';
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(step.number), badgeX, badgeY);

    // Title
    ctx.fillStyle    = `rgba(0,0,0,${isHover || isSel ? 0.85 : 0.65})`;
    ctx.font         = 'bold 12px Georgia, serif';
    ctx.textAlign    = 'left';
    ctx.textBaseline = 'top';
    const titleX = badgeX + badgeR + 8;
    ctx.fillText(step.title, titleX, node.y + 10, node.w - (titleX - node.x) - 12);

    // Time
    if (step.time) {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.font      = '9px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(step.time, node.x + node.w - 10, node.y + 12);
      ctx.textAlign = 'left';
    }

    // Description (truncated)
    ctx.fillStyle = `rgba(0,0,0,${isHover || isSel ? 0.5 : 0.35})`;
    ctx.font      = '10px Georgia, serif';
    const descMaxW = node.w - 24;
    const nodeDescLines = wrapText(ctx, step.description, descMaxW);
    let ndY = node.y + 34;
    for (let l = 0; l < Math.min(nodeDescLines.length, 3); l++) {
      ctx.fillText(nodeDescLines[l], node.x + 12, ndY);
      ndY += 13;
    }

    // Ingredients (compact)
    if (step.ingredients.length > 0) {
      ctx.font = '8.5px monospace';
      ctx.fillStyle = `rgba(0,0,0,${isHover || isSel ? 0.3 : 0.18})`;
      let ix = node.x + 12;
      const iy = ndY + 4;
      let iyLine = iy;

      for (let j = 0; j < step.ingredients.length; j++) {
        const ing = step.ingredients[j];
        const tw  = ctx.measureText(ing).width;

        if (ix + tw > node.x + node.w - 12 && ix > node.x + 12) {
          ix = node.x + 12;
          iyLine += 11;
        }

        ctx.fillText(ing, ix, iyLine);

        ingredientBounds.push({
          stepIndex: i,
          ingredientIndex: j,
          text: ing,
          x: ix - 2,
          y: iyLine - 2,
          w: tw + 4,
          h: 11,
        });

        ix += tw + 12;
      }
    }

    stepBounds.push({ index: i, x: node.x, y: node.y, w: node.w, h: node.h });
  }

  ctx.restore();
  return { stepBounds, ingredientBounds };
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number, r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

// ── Flavor profile ──────────────────────────────────────────────────────────

function drawFlavorProfile(ctx: CanvasRenderingContext2D, ox: number, oy: number, recipe: Recipe) {
  const labels = ['Sweet', 'Salty', 'Sour', 'Bitter', 'Umami'] as const;
  const values = [
    recipe.flavors.sweet, recipe.flavors.salty, recipe.flavors.sour,
    recipe.flavors.bitter, recipe.flavors.umami,
  ];
  const rowH = 26, labelW = 58, gridW = 110, cols = 5;

  ctx.save();
  for (let r = 0; r < labels.length; r++) {
    const ly = oy + r * rowH;

    ctx.fillStyle    = 'rgba(0,0,0,0.5)';
    ctx.font         = '13px Georgia, serif';
    ctx.textAlign    = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(labels[r], ox + labelW, ly + rowH / 2);

    for (let c = 0; c <= cols; c++) {
      const gx = ox + labelW + 10 + (gridW / cols) * c;
      ctx.beginPath();
      ctx.moveTo(gx, ly + 4);
      ctx.lineTo(gx, ly + rowH - 4);
      ctx.strokeStyle = 'rgba(0,0,0,0.06)';
      ctx.lineWidth   = 0.5;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(ox + labelW + 10, ly + rowH / 2);
    ctx.lineTo(ox + labelW + 10 + gridW, ly + rowH / 2);
    ctx.strokeStyle = 'rgba(0,0,0,0.04)';
    ctx.lineWidth   = 0.5;
    ctx.stroke();

    const dotX = ox + labelW + 10 + (values[r] / cols) * gridW;
    ctx.beginPath();
    ctx.arc(dotX, ly + rowH / 2, 4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fill();
  }
  ctx.textAlign = 'left';
  ctx.restore();
}

// ── 3D card-flip animation ──────────────────────────────────────────────────

export function drawCardFlip(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  stepIndex: number,
  progress: number,
  originX: number,
  originY: number,
  originW: number,
  originH: number,
  currentZoom: number,
  currentPanX: number,
  currentPanY: number,
  recipe: Recipe,
) {
  if (stepIndex < 0 || stepIndex >= recipe.steps.length) return;
  const step = recipe.steps[stepIndex];

  ctx.save();

  // Convert world-space origin to screen-space
  const screenOX = originX * currentZoom + currentPanX;
  const screenOY = originY * currentZoom + currentPanY;
  const screenOW = originW * currentZoom;
  const screenOH = originH * currentZoom;

  // Target: a large card centered on screen
  const targetW = Math.min(canvasW * 0.7, 520);
  const targetH = Math.min(canvasH * 0.75, 420);
  const targetX = (canvasW - targetW) / 2;
  const targetY = (canvasH - targetH) / 2;

  // Interpolate position and size
  const p = progress;
  const cx = screenOX + screenOW / 2 + (targetX + targetW / 2 - (screenOX + screenOW / 2)) * p;
  const cy = screenOY + screenOH / 2 + (targetY + targetH / 2 - (screenOY + screenOH / 2)) * p;
  const w  = screenOW + (targetW - screenOW) * p;
  const h  = screenOH + (targetH - screenOH) * p;

  // Dim background
  ctx.fillStyle = `rgba(245,240,235,${0.7 * p})`;
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Position at card center
  ctx.translate(cx, cy);

  const cardX = -w / 2;
  const cardY = -h / 2;

  // Shadow (grows with progress)
  const shadowBlur = 8 + 24 * p;
  ctx.shadowColor = `rgba(0,0,0,${0.12 + 0.08 * p})`;
  ctx.shadowBlur = shadowBlur;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 4 * p;

  // Card background
  ctx.fillStyle = '#f5f0eb';
  roundRect(ctx, cardX, cardY, w, h, 12);
  ctx.fill();

  // Reset shadow for content
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;

  // Card border
  ctx.strokeStyle = 'rgba(0,0,0,0.1)';
  ctx.lineWidth = 1;
  roundRect(ctx, cardX, cardY, w, h, 12);
  ctx.stroke();

  {
    const textAlpha = p;
    const pad = 24;
    const textX = cardX + pad;
    const textW = w - pad * 2;
    let ty = cardY + pad;

    // Step number badge
    const badgeR = 16;
    ctx.beginPath();
    ctx.arc(textX + badgeR, ty + badgeR, badgeR, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(0,0,0,${0.5 * textAlpha})`;
    ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${textAlpha})`;
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(step.number), textX + badgeR, ty + badgeR);

    // Title
    ctx.fillStyle = `rgba(0,0,0,${0.85 * textAlpha})`;
    ctx.font = 'bold 20px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const titleX = textX + badgeR * 2 + 12;
    const titleLines = wrapText(ctx, step.title, textW - badgeR * 2 - 12);
    for (const line of titleLines) {
      ctx.fillText(line, titleX, ty);
      ty += 26;
    }
    ty += 4;

    // Time
    if (step.time) {
      ctx.fillStyle = `rgba(0,0,0,${0.25 * textAlpha})`;
      ctx.font = '11px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(step.time, cardX + w - pad, cardY + pad + 4);
      ctx.textAlign = 'left';
    }

    // Divider
    ty += 4;
    ctx.beginPath();
    ctx.moveTo(textX, ty);
    ctx.lineTo(textX + textW, ty);
    ctx.strokeStyle = `rgba(0,0,0,${0.08 * textAlpha})`;
    ctx.lineWidth = 0.5;
    ctx.stroke();
    ty += 12;

    // Description
    ctx.fillStyle = `rgba(0,0,0,${0.55 * textAlpha})`;
    ctx.font = '13px Georgia, serif';
    const descLines = wrapText(ctx, step.description, textW);
    for (const line of descLines) {
      ctx.fillText(line, textX, ty);
      ty += 18;
    }
    ty += 16;

    // Ingredients
    if (step.ingredients.length > 0) {
      ctx.fillStyle = `rgba(0,0,0,${0.2 * textAlpha})`;
      ctx.font = '9px monospace';
      ctx.fillText('INGREDIENTS', textX, ty);
      ty += 16;

      ctx.fillStyle = `rgba(0,0,0,${0.4 * textAlpha})`;
      ctx.font = '11px monospace';
      for (const ing of step.ingredients) {
        ctx.fillText(`· ${ing}`, textX + 4, ty);
        ty += 16;
      }
    }
  }

  ctx.restore();
}

// ── Step navigation chrome (screen-space overlay) ───────────────────────────

export function drawStepChrome(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  selectedStep: number,
  recipe: Recipe,
) {
  ctx.save();

  // Step progress dots
  const dotR = 4;
  const dotGap = 16;
  const totalW = (recipe.steps.length - 1) * dotGap;
  const dotX0 = canvasW / 2 - totalW / 2;

  for (let i = 0; i < recipe.steps.length; i++) {
    const x = dotX0 + i * dotGap;
    ctx.beginPath();
    ctx.arc(x, 20, i === selectedStep ? dotR : dotR * 0.6, 0, Math.PI * 2);
    ctx.fillStyle = i === selectedStep ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.12)';
    ctx.fill();
  }

  // Counter
  const counter = `${selectedStep + 1} / ${recipe.steps.length}`;
  ctx.fillStyle    = 'rgba(0,0,0,0.2)';
  ctx.font         = '10px monospace';
  ctx.textAlign    = 'right';
  ctx.textBaseline = 'top';
  ctx.fillText(counter, canvasW - 20, 14);

  // Nav arrows
  ctx.fillStyle    = 'rgba(0,0,0,0.12)';
  ctx.font         = '24px monospace';
  ctx.textAlign    = 'center';
  ctx.textBaseline = 'middle';
  if (selectedStep > 0) ctx.fillText('\u2190', 28, canvasH / 2);
  if (selectedStep < recipe.steps.length - 1) ctx.fillText('\u2192', canvasW - 28, canvasH / 2);

  // Hint
  ctx.fillStyle    = 'rgba(0,0,0,0.12)';
  ctx.font         = '8px monospace';
  ctx.textBaseline = 'bottom';
  ctx.fillText('SWIPE \u2190 \u2192 TO NAVIGATE', canvasW / 2, canvasH - 10);

  ctx.restore();
}

// ── ASCII twirl animation ───────────────────────────────────────────────────

export function drawTwirlEffect(
  ctx: CanvasRenderingContext2D,
  grabbed: GrabbedIngredient,
  cursorX: number,
  cursorY: number,
  angle: number,
  elapsedMs: number,
) {
  ctx.save();

  const chars = grabbed.text.split('');
  const n = chars.length;
  const t = Math.min(elapsedMs / 400, 1); // ramp up over 400ms

  // Orbit radius grows with time
  const baseRadius = 20 + t * 60;

  ctx.font         = '11px monospace';
  ctx.textAlign    = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < n; i++) {
    const charAngle = angle + (i / n) * Math.PI * 2;
    const r = baseRadius * t;
    const x = cursorX + Math.cos(charAngle) * r;
    const y = cursorY + Math.sin(charAngle) * r;

    // Trail: draw 2 ghost chars behind
    for (let trail = 2; trail >= 0; trail--) {
      const ta = charAngle - trail * 0.15;
      const tx = cursorX + Math.cos(ta) * r;
      const ty = cursorY + Math.sin(ta) * r;
      const alpha = trail === 0 ? 0.7 : 0.7 / (trail * 3);

      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(charAngle + Math.PI / 2);
      ctx.fillStyle = `rgba(0,0,0,${alpha})`;
      ctx.fillText(chars[i], 0, 0);
      ctx.restore();
    }
  }

  // Center label
  ctx.fillStyle    = 'rgba(0,0,0,0.15)';
  ctx.font         = '8px monospace';
  ctx.textAlign    = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(grabbed.text, cursorX, cursorY);

  ctx.restore();
}

// ── Hand cursor ─────────────────────────────────────────────────────────────

export function drawHandCursor(
  ctx: CanvasRenderingContext2D,
  indexTip: Pt,
  isPinching: boolean,
  pinchMidpoint: Pt,
  isGrabbing: boolean,
) {
  const pt = isPinching ? pinchMidpoint : indexTip;
  ctx.save();

  if (isGrabbing) {
    // Filled grab indicator
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else if (isPinching) {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 10, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth   = 1;
    ctx.stroke();
  } else {
    const arm = 6, gap = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth   = 0.8;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as [number, number][]) {
      ctx.beginPath();
      ctx.moveTo(pt.x + dx * gap, pt.y + dy * gap);
      ctx.lineTo(pt.x + dx * (gap + arm), pt.y + dy * (gap + arm));
      ctx.stroke();
    }
  }

  ctx.restore();
}

// ── Hand skeleton visualization (for the PiP overlay) ───────────────────────

const HAND_BONE_CONNECTIONS: [number, number][] = [
  // Thumb
  [0, 1], [1, 2], [2, 3], [3, 4],
  // Index
  [0, 5], [5, 6], [6, 7], [7, 8],
  // Middle
  [5, 9], [9, 10], [10, 11], [11, 12],
  // Ring
  [9, 13], [13, 14], [14, 15], [15, 16],
  // Pinky
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

const FINGERTIP_IDS = [4, 8, 12, 16, 20];

export function drawHandSkeleton(
  ctx: CanvasRenderingContext2D,
  landmarks: Pt[],
  isPinching: boolean,
) {
  if (landmarks.length < 21) return;
  ctx.save();

  // Bones — bright white lines
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';

  for (const [a, b] of HAND_BONE_CONNECTIONS) {
    const la = landmarks[a];
    const lb = landmarks[b];
    ctx.beginPath();
    ctx.moveTo(la.x, la.y);
    ctx.lineTo(lb.x, lb.y);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.stroke();
  }

  // Joints — all landmarks
  for (let i = 0; i < landmarks.length; i++) {
    const lm = landmarks[i];
    const isTip = FINGERTIP_IDS.includes(i);
    const isWrist = i === 0;
    const r = isTip ? 5 : isWrist ? 6 : 3;

    ctx.beginPath();
    ctx.arc(lm.x, lm.y, r, 0, Math.PI * 2);

    if (isTip) {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 1;
      ctx.stroke();
    } else if (isWrist) {
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fill();
    }
  }

  // Pinch indicator — line between thumb and index with distance
  if (isPinching) {
    const thumb = landmarks[4];
    const index = landmarks[8];
    ctx.beginPath();
    ctx.moveTo(thumb.x, thumb.y);
    ctx.lineTo(index.x, index.y);
    ctx.strokeStyle = 'rgba(255,220,100,0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Glow on pinch midpoint
    const mx = (thumb.x + index.x) / 2;
    const my = (thumb.y + index.y) / 2;
    ctx.beginPath();
    ctx.arc(mx, my, 8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,220,100,0.3)';
    ctx.fill();
  }

  // Landmark labels for fingertips
  ctx.fillStyle    = 'rgba(255,255,255,0.5)';
  ctx.font         = '8px monospace';
  ctx.textAlign    = 'center';
  ctx.textBaseline = 'bottom';
  const tipLabels = ['thumb', 'index', 'middle', 'ring', 'pinky'];
  for (let i = 0; i < FINGERTIP_IDS.length; i++) {
    const lm = landmarks[FINGERTIP_IDS[i]];
    ctx.fillText(tipLabels[i], lm.x, lm.y - 8);
  }

  ctx.restore();
}

// ── Card-off-deck swipe animation ──────────────────────────────────────────

/**
 * Draws the outgoing recipe card being swiped off like a card from a deck.
 * Call this AFTER drawing the new recipe (so the old card is on top).
 * progress: 0 = card fully visible, 1 = card fully off screen.
 */
export function drawCardSwipeOut(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  progress: number,
  direction: 1 | -1,
  recipe: Recipe,
) {
  if (progress >= 1) return;

  ctx.save();

  // Card dimensions — full canvas with margins
  const margin = 20;
  const cardW = canvasW - margin * 2;
  const cardH = canvasH - margin * 2;
  const cardX = margin;
  const cardY = margin;

  // Animate: translate off screen + rotate like flicking a card
  const maxRotation = 15 * (Math.PI / 180); // 15 degrees
  const translateX = direction * canvasW * 1.3 * progress;
  const rotation = direction * maxRotation * progress;
  const opacity = 1 - progress;

  ctx.translate(canvasW / 2 + translateX, canvasH / 2);
  ctx.rotate(rotation);
  ctx.translate(-canvasW / 2, -canvasH / 2);
  ctx.globalAlpha = opacity;

  // Card shadow
  ctx.shadowColor = `rgba(0,0,0,${0.15 * opacity})`;
  ctx.shadowBlur = 20 + 30 * progress;
  ctx.shadowOffsetX = direction * 10 * progress;
  ctx.shadowOffsetY = 5;

  // Card background
  ctx.fillStyle = '#f5f0eb';
  roundRect(ctx, cardX, cardY, cardW, cardH, 16);
  ctx.fill();

  // Reset shadow
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;

  // Card border
  ctx.strokeStyle = 'rgba(0,0,0,0.08)';
  ctx.lineWidth = 1;
  roundRect(ctx, cardX, cardY, cardW, cardH, 16);
  ctx.stroke();

  // Draw recipe title on the card
  const pad = 40;
  let ty = cardY + pad;

  ctx.fillStyle = 'rgba(0,0,0,0.85)';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const titleLines = wrapText(ctx, recipe.title, cardW - pad * 2);
  for (const line of titleLines) {
    ctx.fillText(line, cardX + pad, ty);
    ty += 40;
  }
  ty += 12;

  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.font = 'italic 13px Georgia, serif';
  ctx.fillText(`by ${recipe.author}`, cardX + pad, ty);
  ty += 24;

  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.font = '13px Georgia, serif';
  const descLines = wrapText(ctx, recipe.description, cardW - pad * 2);
  for (const line of descLines.slice(0, 4)) {
    ctx.fillText(line, cardX + pad, ty);
    ty += 18;
  }

  ctx.restore();
}
