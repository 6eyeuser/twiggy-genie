/**
 * Reviewed dish config for all 46 base dish names (Appendix A + Part 4/5).
 * The dataset has no category or description field: categories and one honest line per base dish
 * are derived here. Lines make no ingredient or allergen claims.
 */

export type DishCategory =
  | 'Breakfast & South Indian'
  | 'Biryani & Rice'
  | 'Chinese'
  | 'Curries & Mains'
  | 'Seafood'
  | 'Plates & Thali'
  | 'Street Food'
  | 'Healthy'
  | 'Desserts';

export type BuildAnimation =
  | 'pan-sizzle'
  | 'steamer'
  | 'bowl-build'
  | 'handi-build'
  | 'wok-toss'
  | 'kadai-pour'
  | 'sizzling-pan'
  | 'stacked-plate'
  | 'stacked-roll'
  | 'chaat-toss'
  | 'salad-toss'
  | 'drizzle'
  | 'snap-stack';

export type StageColour = 'yellow' | 'red' | 'violet' | 'paper';

export interface BaseDishConfig {
  slug: string;
  category: DishCategory;
  animation: BuildAnimation;
  stage: StageColour;
  line: string;
  /** decorative build parts, illustration only (never named allergens) */
  parts: string[];
  accent: string;
}

export const DISH_CATEGORY_ORDER: DishCategory[] = [
  'Breakfast & South Indian',
  'Biryani & Rice',
  'Chinese',
  'Curries & Mains',
  'Seafood',
  'Plates & Thali',
  'Street Food',
  'Healthy',
  'Desserts',
];

const cfg = (
  slug: string,
  category: DishCategory,
  animation: BuildAnimation,
  stage: StageColour,
  line: string,
  parts: string[],
  accent: string,
): BaseDishConfig => ({ slug, category, animation, stage, line, parts, accent });

export const BASE_DISHES: Record<string, BaseDishConfig> = {
  'Masala Dosa': cfg('masala-dosa', 'Breakfast & South Indian', 'pan-sizzle', 'yellow', 'A crisp South Indian crepe plate, a breakfast favourite across India.', ['batter', 'fold', 'sides'], '#F32920'),
  'Mysore Masala Dosa': cfg('mysore-masala-dosa', 'Breakfast & South Indian', 'pan-sizzle', 'yellow', 'A spicier Mysore-style dosa plate for a hearty breakfast.', ['batter', 'fold', 'sides'], '#F32920'),
  'Idli Sambar': cfg('idli-sambar', 'Breakfast & South Indian', 'steamer', 'yellow', 'Soft steamed cakes with a lentil-style dip, a light South Indian breakfast.', ['lid', 'pieces', 'pour'], '#FFBF32'),
  'Medu Vada': cfg('medu-vada', 'Breakfast & South Indian', 'steamer', 'yellow', 'Savoury fried rings, a classic South Indian snack or breakfast.', ['lid', 'pieces', 'pour'], '#FFBF32'),
  'Rava Upma': cfg('rava-upma', 'Breakfast & South Indian', 'bowl-build', 'yellow', 'A warm savoury semolina-style bowl, light and comforting.', ['base', 'toppings', 'steam'], '#7B3FE4'),
  'Millet Khichdi': cfg('millet-khichdi', 'Breakfast & South Indian', 'bowl-build', 'yellow', 'A gentle one-bowl millet-style meal, easy on the stomach.', ['base', 'toppings', 'steam'], '#7B3FE4'),
  'Hyderabadi Chicken Biryani': cfg('hyderabadi-chicken-biryani', 'Biryani & Rice', 'handi-build', 'red', 'A layered Hyderabadi-style biryani, a centrepiece for a big meal.', ['rice', 'layers', 'lid', 'steam'], '#7B3FE4'),
  'Mutton Biryani': cfg('mutton-biryani', 'Biryani & Rice', 'handi-build', 'red', 'A slow-cooked layered biryani for a filling dinner.', ['rice', 'layers', 'lid', 'steam'], '#7B3FE4'),
  'Paneer Biryani': cfg('paneer-biryani', 'Biryani & Rice', 'handi-build', 'red', 'A vegetarian layered biryani with soft cubes, rich and aromatic.', ['rice', 'layers', 'lid', 'steam'], '#7B3FE4'),
  'Veg Dum Biryani': cfg('veg-dum-biryani', 'Biryani & Rice', 'handi-build', 'red', 'A dum-style vegetable biryani, fragrant and filling.', ['rice', 'layers', 'lid', 'steam'], '#7B3FE4'),
  'Egg Biryani': cfg('egg-biryani', 'Biryani & Rice', 'handi-build', 'red', 'A layered biryani topped with boiled egg halves.', ['rice', 'layers', 'lid', 'steam'], '#7B3FE4'),
  'Schezwan Fried Rice': cfg('schezwan-fried-rice', 'Biryani & Rice', 'wok-toss', 'red', 'A hot wok-tossed rice with a punchy Schezwan-style kick.', ['toss', 'flame'], '#F32920'),
  'Egg Fried Rice': cfg('egg-fried-rice', 'Biryani & Rice', 'wok-toss', 'red', 'A quick wok-tossed rice with egg, a takeaway classic.', ['toss', 'flame'], '#F32920'),
  'Lemon Rice': cfg('lemon-rice', 'Biryani & Rice', 'wok-toss', 'red', 'A bright, tangy rice dish, light and quick.', ['toss', 'flame'], '#FFBF32'),
  'Jeera Rice': cfg('jeera-rice', 'Biryani & Rice', 'wok-toss', 'red', 'Simple cumin-tempered rice, a gentle side or light meal.', ['toss', 'flame'], '#FFBF32'),
  'Veg Hakka Noodles': cfg('veg-hakka-noodles', 'Chinese', 'wok-toss', 'red', 'A wok-tossed noodle bowl with crunchy vegetables.', ['toss', 'flame'], '#F32920'),
  'Veg Manchurian': cfg('veg-manchurian', 'Chinese', 'wok-toss', 'red', 'Crisp vegetable balls in a glossy Indo-Chinese sauce.', ['toss', 'flame', 'sauce'], '#7B3FE4'),
  'Chilli Paneer': cfg('chilli-paneer', 'Chinese', 'wok-toss', 'red', 'A spicy-sweet Indo-Chinese paneer stir-fry.', ['toss', 'flame', 'sauce'], '#F32920'),
  'Kung Pao Chicken': cfg('kung-pao-chicken', 'Chinese', 'wok-toss', 'red', 'A bold, saucy wok stir-fry with a chilli kick.', ['toss', 'flame', 'sauce'], '#F32920'),
  'Butter Chicken': cfg('butter-chicken', 'Curries & Mains', 'kadai-pour', 'violet', 'A creamy tomato-style curry, a rich dinner favourite.', ['pieces', 'gravy', 'garnish'], '#F32920'),
  'Paneer Butter Masala': cfg('paneer-butter-masala', 'Curries & Mains', 'kadai-pour', 'violet', 'A rich, velvety vegetarian curry bowl with soft cubes.', ['pieces', 'gravy', 'garnish'], '#F32920'),
  'Kadai Paneer': cfg('kadai-paneer', 'Curries & Mains', 'kadai-pour', 'violet', 'A rustic kadai-style paneer curry with peppers.', ['pieces', 'gravy', 'garnish'], '#FFBF32'),
  'Rogan Josh': cfg('rogan-josh', 'Curries & Mains', 'kadai-pour', 'violet', 'A deep, aromatic slow-cooked curry.', ['pieces', 'gravy', 'garnish'], '#F32920'),
  'Chettinad Chicken': cfg('chettinad-chicken', 'Curries & Mains', 'kadai-pour', 'violet', 'A peppery South Indian-style curry, bold and warming.', ['pieces', 'gravy', 'garnish'], '#F32920'),
  'Dal Makhani': cfg('dal-makhani', 'Curries & Mains', 'kadai-pour', 'violet', 'A slow-simmered creamy lentil bowl, comforting and rich.', ['pieces', 'gravy', 'garnish'], '#7B3FE4'),
  'Fish Fry': cfg('fish-fry', 'Seafood', 'sizzling-pan', 'violet', 'A crispy pan-fried fish plate with a tangy edge.', ['pieces', 'sizzle', 'steam'], '#FFBF32'),
  'Prawn Curry': cfg('prawn-curry', 'Seafood', 'sizzling-pan', 'violet', 'A coastal-style curry bowl, spicy and aromatic.', ['pieces', 'sizzle', 'steam'], '#F32920'),
  'Crab Masala': cfg('crab-masala', 'Seafood', 'sizzling-pan', 'violet', 'A robust masala-style seafood curry.', ['pieces', 'sizzle', 'steam'], '#F32920'),
  'Veg Thali (Coastal)': cfg('veg-thali-coastal', 'Plates & Thali', 'stacked-plate', 'yellow', 'A full coastal-style thali plate with several small bowls.', ['plate', 'bowl1', 'bowl2', 'bowl3'], '#FFBF32'),
  'Chole Bhature': cfg('chole-bhature', 'Plates & Thali', 'stacked-plate', 'yellow', 'A hearty North Indian plate with fluffy bread and chickpea gravy.', ['plate', 'bowl1', 'bread'], '#F32920'),
  'Pav Bhaji': cfg('pav-bhaji', 'Plates & Thali', 'stacked-plate', 'yellow', 'A buttery mashed-vegetable style curry with soft buns.', ['plate', 'bowl1', 'bread'], '#F32920'),
  'Aloo Paratha': cfg('aloo-paratha', 'Plates & Thali', 'stacked-plate', 'yellow', 'A stuffed griddle bread plate, filling for breakfast or lunch.', ['plate', 'bread', 'garnish'], '#FFBF32'),
  'Vada Pav': cfg('vada-pav', 'Street Food', 'stacked-roll', 'red', 'The classic Mumbai street sandwich, quick and tasty.', ['layers', 'wrap'], '#FFBF32'),
  'Dabeli': cfg('dabeli', 'Street Food', 'stacked-roll', 'red', 'A sweet, spicy and tangy street sandwich from Kutch.', ['layers', 'wrap'], '#F32920'),
  'Chicken Kathi Roll': cfg('chicken-kathi-roll', 'Street Food', 'stacked-roll', 'red', 'A soft flatbread wrap packed with a smoky filling.', ['layers', 'wrap'], '#F32920'),
  'Bhel Puri': cfg('bhel-puri', 'Street Food', 'chaat-toss', 'yellow', 'A crunchy, tangy puffed-rice street snack, best eaten fast.', ['base', 'toppings', 'drizzle'], '#F32920'),
  'Pani Puri': cfg('pani-puri', 'Street Food', 'chaat-toss', 'yellow', 'Crisp puris filled with spiced flavoured water, a street classic.', ['base', 'toppings', 'drizzle'], '#7B3FE4'),
  'Sprouts Chaat': cfg('sprouts-chaat', 'Street Food', 'chaat-toss', 'yellow', 'A fresh, zesty chaat bowl with a healthy twist.', ['base', 'toppings', 'drizzle'], '#FFBF32'),
  'Quinoa Salad': cfg('quinoa-salad', 'Healthy', 'salad-toss', 'paper', 'A light, protein-rich bowl with crisp greens and toppings.', ['greens', 'toppings'], '#7B3FE4'),
  'Paneer Tikka Salad': cfg('paneer-tikka-salad', 'Healthy', 'salad-toss', 'paper', 'A smoky grilled-cube salad bowl, fresh and filling.', ['greens', 'toppings'], '#F32920'),
  'Grilled Chicken Bowl': cfg('grilled-chicken-bowl', 'Healthy', 'salad-toss', 'paper', 'A balanced high-protein bowl with grilled chicken.', ['greens', 'toppings'], '#FFBF32'),
  'Gulab Jamun': cfg('gulab-jamun', 'Desserts', 'drizzle', 'violet', 'Soft, warm syrupy sweets, a classic Indian dessert.', ['dish', 'syrup'], '#FFBF32'),
  'Rasmalai': cfg('rasmalai', 'Desserts', 'drizzle', 'violet', 'Soft sweet discs in thickened flavoured milk, served chilled.', ['dish', 'syrup'], '#FFBF32'),
  'Chocolate Brownie': cfg('chocolate-brownie', 'Desserts', 'drizzle', 'violet', 'A fudgy chocolate brownie, best with sauce poured over.', ['dish', 'syrup'], '#7B3FE4'),
  'Fruit Custard': cfg('fruit-custard', 'Desserts', 'drizzle', 'violet', 'A creamy chilled dessert bowl with chopped fruit.', ['dish', 'syrup'], '#FFBF32'),
  'Peanut Chikki': cfg('peanut-chikki', 'Desserts', 'snap-stack', 'yellow', 'A crunchy brittle sweet, a nostalgic festival treat.', ['snap', 'stack'], '#FFBF32'),
};

export const VARIANT_RE = /\s*\((Regular|Large|Special|Combo)\)\s*$/i;

export const VARIANT_BADGE: Record<string, string> = {
  regular: 'Regular',
  large: 'Large',
  special: 'Special',
  combo: 'Combo',
};

export function baseDishName(name: string): string {
  return String(name ?? '').replace(VARIANT_RE, '').trim();
}

export function variantBadge(name: string): string | null {
  const m = VARIANT_RE.exec(String(name ?? ''));
  return m ? m[1]! : null;
}

export function dishSlug(name: string): string {
  const base = baseDishName(name);
  return BASE_DISHES[base]?.slug ?? base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function dishConfig(name: string): BaseDishConfig {
  const base = baseDishName(name);
  return (
    BASE_DISHES[base] ?? {
      slug: slugify(base),
      category: 'Plates & Thali',
      animation: 'stacked-plate',
      stage: 'yellow',
      line: 'A house dish from the menu.',
      parts: ['plate', 'bowl1'],
      accent: '#F32920',
    }
  );
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** The dish stage colour token per the design table (Dish page background). */
export function stageColour(token: StageColour): string {
  switch (token) {
    case 'yellow':
      return 'var(--yellow)';
    case 'red':
      return 'var(--red)';
    case 'violet':
      return 'var(--violet)';
    default:
      return 'var(--paper)';
  }
}
