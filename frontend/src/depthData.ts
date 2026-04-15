import type { DepthPinData, IngredientPin } from './DepthPinScene';
import type { Recipe } from './recipeData';

// ── Per-recipe ingredient positions (hand-placed for each photo) ───────────

const RECIPE_PINS: Record<string, IngredientPin[]> = {
  'seafood boil': [
    { name: 'lobster tail',    x: 35, y: 30, depth: 4 },
    { name: 'clams',           x: 65, y: 35, depth: 4 },
    { name: 'corn',            x: 25, y: 55, depth: 3 },
    { name: 'potatoes',        x: 55, y: 60, depth: 2 },
    { name: 'sausage',         x: 75, y: 50, depth: 3 },
    { name: 'bok choy',        x: 20, y: 40, depth: 3 },
    { name: 'garlic butter',   x: 50, y: 75, depth: 1 },
    { name: 'herb sauce',      x: 80, y: 70, depth: 4 },
  ],
  'steak and eggs': [
    { name: 'ribeye',          x: 30, y: 40, depth: 3 },
    { name: 'steamed eggs',    x: 65, y: 35, depth: 3 },
    { name: 'taro cake',       x: 70, y: 55, depth: 2 },
    { name: 'scallion oil',    x: 35, y: 25, depth: 4 },
    { name: 'nam jim jaew',    x: 80, y: 70, depth: 1 },
    { name: 'cilantro',        x: 50, y: 20, depth: 4 },
  ],
  'pan-seared sea bass with wine sauce': [
    { name: 'sea bass fillet',  x: 40, y: 35, depth: 4 },
    { name: 'crispy skin',      x: 35, y: 28, depth: 4 },
    { name: 'mushrooms',        x: 60, y: 55, depth: 3 },
    { name: 'wine sauce',       x: 45, y: 65, depth: 1 },
    { name: 'shallot',          x: 70, y: 45, depth: 2 },
    { name: 'parsley',          x: 25, y: 50, depth: 4 },
    { name: 'butter',           x: 55, y: 75, depth: 1 },
    { name: 'lemon',            x: 78, y: 30, depth: 4 },
  ],
};

// ── Fallback: auto-generate from recipe data ───────────────────────────────

const GARNISH_WORDS = ['cilantro', 'parsley', 'scallion', 'sesame', 'chili', 'lime', 'lemon', 'herb'];
const MAIN_WORDS = ['steak', 'chicken', 'fish', 'shrimp', 'lobster', 'pork', 'beef', 'egg', 'tofu', 'clam', 'sea bass', 'ribeye', 'sausage', 'taro'];
const BASE_WORDS = ['rice', 'noodle', 'pasta', 'bread', 'sauce', 'broth', 'butter', 'oil', 'wine'];

function classifyDepth(name: string): number {
  const lower = name.toLowerCase();
  if (GARNISH_WORDS.some(w => lower.includes(w))) return 4;
  if (MAIN_WORDS.some(w => lower.includes(w))) return 3;
  if (BASE_WORDS.some(w => lower.includes(w))) return 2;
  return 3;
}

function stripQuantity(raw: string): string {
  return raw
    .replace(/^[\d½¼¾⅓⅔]+\s*(oz|lb|g|kg|cups?|tbsp|tsp|bunch|heads?|ears?|cloves?|stalks?|sticks?)\s*/i, '')
    .replace(/\s*\(.*\)/, '')
    .trim();
}

const SCATTER = [
  { x: 25, y: 30 }, { x: 70, y: 25 }, { x: 15, y: 60 },
  { x: 75, y: 55 }, { x: 40, y: 75 }, { x: 55, y: 40 },
  { x: 30, y: 50 }, { x: 65, y: 70 },
];

function autoGenerate(recipe: Recipe): IngredientPin[] {
  return recipe.allIngredients.slice(0, 8).map((raw, i) => {
    const pos = SCATTER[i % SCATTER.length];
    return {
      name: stripQuantity(raw),
      x: pos.x + Math.sin(i * 2.3) * 6,
      y: pos.y + Math.cos(i * 1.7) * 5,
      depth: classifyDepth(raw),
    };
  });
}

// ── Public API ─────────────────────────────────────────────────────────────

export function recipeToDepthCard(recipe: Recipe): DepthPinData {
  const pins = RECIPE_PINS[recipe.title] ?? autoGenerate(recipe);
  return {
    dish: recipe.title,
    ingredients: pins,
  };
}
