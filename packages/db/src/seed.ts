import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { dishRowSchema, restaurantRowSchema, type DishRow, type RestaurantRow } from '@twiggy/schemas';
import { createDb, REPO_ROOT, type DbHandle } from './client';
import { dishes, restaurants } from './schema';

const DATA_CANDIDATES = [
  path.join(REPO_ROOT, 'data/twiggy_genie_v1'),
  path.join(process.cwd(), 'data/twiggy_genie_v1'),
  path.join(process.cwd(), '../../data/twiggy_genie_v1'),
];

function findDataDir(): string {
  for (const c of DATA_CANDIDATES) {
    if (fs.existsSync(path.join(c, 'restaurants.json'))) return c;
  }
  throw new Error('Dataset not found. Run `node scripts/fetch-data.mjs` first (looked in: ' + DATA_CANDIDATES.join(', ') + ')');
}

export interface SeedReport {
  restaurantRows: number;
  dishRows: number;
  restaurantRejects: Array<{ id: string; issues: string }>;
  dishRejects: Array<{ id: string; issues: string }>;
  restaurantsUpserted: number;
  dishesUpserted: number;
}

export async function seed(handle: DbHandle, opts: { quiet?: boolean } = {}): Promise<SeedReport> {
  const dir = findDataDir();
  const rawRestaurants: unknown[] = JSON.parse(fs.readFileSync(path.join(dir, 'restaurants.json'), 'utf8'));
  const rawDishes: unknown[] = JSON.parse(fs.readFileSync(path.join(dir, 'dishes.json'), 'utf8'));

  const report: SeedReport = {
    restaurantRows: rawRestaurants.length,
    dishRows: rawDishes.length,
    restaurantRejects: [],
    dishRejects: [],
    restaurantsUpserted: 0,
    dishesUpserted: 0,
  };

  const okRestaurants: RestaurantRow[] = [];
  for (const [i, raw] of rawRestaurants.entries()) {
    const parsed = restaurantRowSchema.safeParse(raw);
    if (!parsed.success) {
      const id = String((raw as { id?: unknown })?.id ?? `#${i}`);
      report.restaurantRejects.push({ id, issues: parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ') });
    } else {
      okRestaurants.push(parsed.data);
    }
  }

  const okRestaurantIds = new Set(okRestaurants.map((r) => r.id));
  const okDishes: DishRow[] = [];
  for (const [i, raw] of rawDishes.entries()) {
    const parsed = dishRowSchema.safeParse(raw);
    if (!parsed.success) {
      const id = String((raw as { id?: unknown })?.id ?? `#${i}`);
      report.dishRejects.push({ id, issues: parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ') });
      continue;
    }
    if (!okRestaurantIds.has(parsed.data.restaurant_id)) {
      report.dishRejects.push({ id: parsed.data.id, issues: `restaurant_id ${parsed.data.restaurant_id} is not a valid restaurant` });
      continue;
    }
    okDishes.push(parsed.data);
  }

  const { db } = handle;

  // Idempotent upsert: insert ... on conflict (id) do update. Batches keep SQL size small.
  for (let i = 0; i < okRestaurants.length; i += 60) {
    const batch = okRestaurants.slice(i, i + 60).map((r) => ({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: r.description,
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      openHours: r.open_hours,
      isOpen: r.is_open,
      priceBand: r.price_band,
    }));
    const res = await db
      .insert(restaurants)
      .values(batch)
      .onConflictDoUpdate({
        target: restaurants.id,
        set: {
          name: sql`excluded.name`,
          city: sql`excluded.city`,
          cuisine: sql`excluded.cuisine`,
          description: sql`excluded.description`,
          lat: sql`excluded.lat`,
          lng: sql`excluded.lng`,
          rating: sql`excluded.rating`,
          openHours: sql`excluded.open_hours`,
          isOpen: sql`excluded.is_open`,
          priceBand: sql`excluded.price_band`,
        },
      })
      .returning({ id: restaurants.id });
    report.restaurantsUpserted += res.length;
  }

  for (let i = 0; i < okDishes.length; i += 200) {
    const batch = okDishes.slice(i, i + 200).map((d) => ({
      id: d.id,
      restaurantId: d.restaurant_id,
      name: d.name,
      vegType: d.veg_type,
      jainFriendly: d.jain_friendly,
      spiceLevel: d.spice_level,
      allergens: d.allergens,
      pricePaise: d.price * 100,
      prepMinutes: d.prep_minutes,
      rating: d.rating,
    }));
    const res = await db
      .insert(dishes)
      .values(batch)
      .onConflictDoUpdate({
        target: dishes.id,
        set: {
          restaurantId: sql`excluded.restaurant_id`,
          name: sql`excluded.name`,
          vegType: sql`excluded.veg_type`,
          jainFriendly: sql`excluded.jain_friendly`,
          spiceLevel: sql`excluded.spice_level`,
          allergens: sql`excluded.allergens`,
          pricePaise: sql`excluded.price_paise`,
          prepMinutes: sql`excluded.prep_minutes`,
          rating: sql`excluded.rating`,
        },
      })
      .returning({ id: dishes.id });
    report.dishesUpserted += res.length;
  }

  if (!opts.quiet) {
    console.log(`Seed: restaurants rows=${report.restaurantRows} accepted=${okRestaurants.length} rejected=${report.restaurantRejects.length}`);
    console.log(`Seed: dishes rows=${report.dishRows} accepted=${okDishes.length} rejected=${report.dishRejects.length}`);
    for (const r of [...report.restaurantRejects, ...report.dishRejects].slice(0, 20)) console.log(`  REJECT ${r.id}: ${r.issues}`);
  }
  return report;
}

async function main() {
  const handle = await createDb();
  try {
    const report = await seed(handle);
    const res: any = await handle.db.execute(
      sql`select (select count(*)::int from restaurants) as r, (select count(*)::int from dishes) as d`,
    );
    const row = (res.rows ?? res)[0];
    console.log(`DB now holds ${row.r} restaurants and ${row.d} dishes.`);
    if (row.r !== 120 || row.d !== 3000) {
      if (report.restaurantRejects.length === 0 && report.dishRejects.length === 0) {
        throw new Error('Count mismatch without rejects');
      }
    }
  } finally {
    await handle.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
