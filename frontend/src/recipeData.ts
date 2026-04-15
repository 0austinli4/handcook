export interface RecipeStep {
  number: number;
  title: string;
  description: string;
  time?: string;
  ingredients: string[];
}

export interface FlavorProfile {
  sweet: number;   // 0–5
  salty: number;
  sour: number;
  bitter: number;
  umami: number;
}

export interface Recipe {
  title: string;
  author: string;
  description: string;
  image?: string;
  allIngredients: string[];
  flavors: FlavorProfile;
  recentlyUsedIn?: string;
  steps: RecipeStep[];
}

export const RECIPES: Recipe[] = [
  {
    title: 'seafood boil',
    author: 'computerspoon',
    image: '/recipes/seafood_boil.png',
    description:
      'A mixed seafood boil plated family-style: lobster and clams with corn, small potatoes, smoked sausage and bok choy, served with a garlicky butter sauce and a bright green herb sauce.',
    allIngredients: [
      '2 lobster tails',
      '1 lb clams',
      '4 ears corn (halved)',
      '1 lb small potatoes',
      '12 oz smoked sausage (sliced)',
      '4 heads baby bok choy',
      '6 cloves garlic',
      '1 stick butter',
      '1 lemon',
      '2 tbsp Old Bay seasoning',
      '1 bunch cilantro',
      '1 bunch parsley',
      '2 jalapeños',
      '¼ cup olive oil',
      '2 tbsp rice vinegar',
    ],
    flavors: { sweet: 2, salty: 2.5, sour: 1, bitter: 0.5, umami: 3.5 },
    recentlyUsedIn: 'sunday family dinner',
    steps: [
      {
        number: 1,
        title: 'Make the sauces',
        description:
          'For the garlic butter: melt butter in a small pot, add minced garlic and cook until fragrant, squeeze in half a lemon, season with Old Bay. Keep warm. For the herb sauce: blend cilantro, parsley, jalapeños, olive oil, rice vinegar, and a pinch of salt until smooth and bright green.',
        time: '10m',
        ingredients: [
          '6 cloves garlic',
          '1 stick butter',
          '1 lemon',
          '2 tbsp Old Bay seasoning',
          '1 bunch cilantro',
          '1 bunch parsley',
          '2 jalapeños',
          '¼ cup olive oil',
          '2 tbsp rice vinegar',
        ],
      },
      {
        number: 2,
        title: 'Boil the base',
        description:
          'Bring a large pot of heavily seasoned water to a rolling boil — add remaining Old Bay, halved lemon, and a fistful of salt. Add potatoes first since they take the longest. After 10 minutes, add the corn and smoked sausage.',
        time: '15m',
        ingredients: [
          '1 lb small potatoes',
          '4 ears corn (halved)',
          '12 oz smoked sausage (sliced)',
          '2 tbsp Old Bay seasoning',
        ],
      },
      {
        number: 3,
        title: 'Cook the seafood',
        description:
          'Add clams to the pot — they need about 5 minutes to open. Two minutes after the clams go in, add the lobster tails and bok choy. Everything finishes together. Discard any clams that don\'t open.',
        time: '7m',
        ingredients: [
          '2 lobster tails',
          '1 lb clams',
          '4 heads baby bok choy',
        ],
      },
      {
        number: 4,
        title: 'Plate and serve',
        description:
          'Drain everything and tumble it onto a big platter — don\'t be precious about it. Pile the lobster and clams on top, tuck the bok choy around the edges. Pour the garlic butter over everything while it\'s still hot. Serve the green herb sauce on the side. Eat with your hands.',
        ingredients: [
          '1 stick butter',
          '1 bunch cilantro',
        ],
      },
    ],
  },
  {
    title: 'steak and eggs',
    author: 'computerspoon',
    image: '/recipes/steak_and_eggs.png',
    description:
      'Ribeye topped with scallion oil, steamed eggs with a taro cake layer underneath, nam jim jaew dipping sauce for the steak.',
    allIngredients: [
      '1 ribeye steak (1.5 inch thick)',
      '4 large eggs',
      '200 g taro cake (cubed)',
      '4 stalks scallion',
      '¼ cup vegetable oil',
      '2 tbsp fish sauce',
      '2 tbsp lime juice',
      '1 tbsp toasted rice powder',
      '1 tsp chili flakes',
      '1 bunch cilantro',
      'salt and black pepper',
    ],
    flavors: { sweet: 1, salty: 3, sour: 1.5, bitter: 0.5, umami: 4.5 },
    recentlyUsedIn: 'weekend brunch',
    steps: [
      {
        number: 1,
        title: 'Make the nam jim jaew',
        description:
          'Mix fish sauce, lime juice, toasted rice powder, chili flakes, and finely sliced shallots or scallion whites in a small bowl. Taste and adjust — it should be sour, salty, and a little spicy. The toasted rice powder gives it body. Set aside.',
        time: '5m',
        ingredients: [
          '2 tbsp fish sauce',
          '2 tbsp lime juice',
          '1 tbsp toasted rice powder',
          '1 tsp chili flakes',
          '4 stalks scallion',
        ],
      },
      {
        number: 2,
        title: 'Steam the eggs with taro cake',
        description:
          'Layer cubed taro cake in the bottom of a heatproof bowl. Beat eggs with a pinch of salt and a splash of water, pour over the taro. Steam over medium heat for 12-15 minutes until the eggs are just set and silky — don\'t overcook. The taro underneath gets soft and creamy.',
        time: '15m',
        ingredients: [
          '4 large eggs',
          '200 g taro cake (cubed)',
          'salt and black pepper',
        ],
      },
      {
        number: 3,
        title: 'Sear the steak',
        description:
          'Pat the ribeye dry and season aggressively with salt and pepper. Get a cast iron ripping hot, sear 4 minutes per side for medium-rare. Rest for 5 minutes on a cutting board — don\'t skip the rest.',
        time: '15m',
        ingredients: [
          '1 ribeye steak (1.5 inch thick)',
          'salt and black pepper',
        ],
      },
      {
        number: 4,
        title: 'Make the scallion oil',
        description:
          'Slice scallion greens into thin rings. Heat vegetable oil until shimmering, pour it directly over the scallions in a heatproof bowl — it should sizzle and turn bright green. Add a pinch of salt.',
        time: '3m',
        ingredients: [
          '4 stalks scallion',
          '¼ cup vegetable oil',
        ],
      },
      {
        number: 5,
        title: 'Plate and serve',
        description:
          'Slice the steak against the grain, fan it out on the plate. Spoon the hot scallion oil over the steak. Place the steamed egg and taro cake alongside. Scatter cilantro over everything. Serve the nam jim jaew in a small bowl for dipping.',
        ingredients: [
          '1 bunch cilantro',
        ],
      },
    ],
  },
  {
    title: 'pan-seared sea bass with wine sauce',
    author: 'computerspoon',
    image: '/recipes/sea_bass.png',
    description:
      'Crispy-skinned sea bass fillets in a rich white wine and butter sauce with sautéed mushrooms, garlic, and fresh herbs. Restaurant-level fish at home.',
    allIngredients: [
      '2 sea bass fillets (skin-on)',
      '200 g mixed mushrooms (shiitake, cremini)',
      '4 cloves garlic (minced)',
      '¾ cup dry white wine',
      '3 tbsp cold butter (cubed)',
      '2 tbsp olive oil',
      '1 shallot (sliced)',
      '1 bunch fresh parsley',
      '1 bunch fresh cilantro',
      '2 scallion stalks',
      '1 lemon',
      'salt and white pepper',
    ],
    flavors: { sweet: 1.5, salty: 2.5, sour: 2, bitter: 0.5, umami: 3.5 },
    steps: [
      {
        number: 1,
        title: 'Prep the fish',
        description:
          'Pat the sea bass fillets completely dry — this is the single most important step for crispy skin. Score the skin lightly with a sharp knife to prevent curling. Season both sides with salt and white pepper.',
        time: '5m',
        ingredients: [
          '2 sea bass fillets (skin-on)',
          'salt and white pepper',
        ],
      },
      {
        number: 2,
        title: 'Sear the fish',
        description:
          'Heat olive oil in a stainless steel pan over medium-high until it shimmers. Place fillets skin-side down and press gently with a spatula for the first 30 seconds to ensure full contact. Cook 4 minutes without moving until the skin is deeply golden and crispy. Flip and cook 1-2 minutes more. Remove to a plate.',
        time: '7m',
        ingredients: [
          '2 sea bass fillets (skin-on)',
          '2 tbsp olive oil',
        ],
      },
      {
        number: 3,
        title: 'Build the sauce',
        description:
          'In the same pan, add sliced shallot and mushrooms. Cook until mushrooms release their liquid and turn golden. Add minced garlic, cook 30 seconds. Deglaze with white wine and let it reduce by half — scrape up all the browned bits from the fish. Remove from heat and swirl in cold butter cubes one at a time until the sauce is glossy and emulsified.',
        time: '8m',
        ingredients: [
          '200 g mixed mushrooms (shiitake, cremini)',
          '4 cloves garlic (minced)',
          '¾ cup dry white wine',
          '3 tbsp cold butter (cubed)',
          '1 shallot (sliced)',
        ],
      },
      {
        number: 4,
        title: 'Plate and garnish',
        description:
          'Spoon the mushroom wine sauce onto a platter, nestle the fish fillets skin-side up on top. Scatter torn parsley, cilantro, and curled scallion greens over and around the fish. Finish with a squeeze of lemon.',
        ingredients: [
          '1 bunch fresh parsley',
          '1 bunch fresh cilantro',
          '2 scallion stalks',
          '1 lemon',
        ],
      },
    ],
  },
];

/** Default recipe (backward compat) */
export const RECIPE: Recipe = RECIPES[0];
