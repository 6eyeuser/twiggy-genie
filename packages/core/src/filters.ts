export interface DishFilterInput {
  query?: string | null;
  cuisine?: string | null;
  veg?: boolean | null;
  maxPricePaise?: number | null;
  minRating?: number | null;
  spiceLevel?: number | null;
}

export interface DishFilterShape {
  name: string;
  vegType: string;
  pricePaise: number;
  rating: number;
  spiceLevel: number;
  restaurantCuisine?: string;
}

export function matchesDishFilters(dish: DishFilterShape, f: DishFilterInput, restaurantName = ''): boolean {
  if (f.veg === true && dish.vegType !== 'veg') return false;
  if (f.maxPricePaise != null && dish.pricePaise > f.maxPricePaise) return false;
  if (f.minRating != null && dish.rating < f.minRating) return false;
  if (f.spiceLevel != null && dish.spiceLevel < f.spiceLevel) return false;
  if (f.cuisine && (dish.restaurantCuisine ?? '').toLowerCase() !== f.cuisine.toLowerCase()) return false;
  if (f.query) {
    const q = f.query.toLowerCase();
    const hay = `${dish.name} ${restaurantName}`.toLowerCase();
    if (!q.split(/\s+/).every((tok) => hay.includes(tok))) return false;
  }
  return true;
}
