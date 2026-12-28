import { z } from 'zod';

// ---------- enums and constants (traced to the real dataset, see docs/DATA.md) ----------

export const DIETS = ['jain', 'veg', 'eggetarian', 'nonveg'] as const;
export const dietSchema = z.enum(DIETS);
export type Diet = (typeof DIETS)[number];

export const VEG_TYPES = ['veg', 'egg', 'nonveg'] as const;
export const vegTypeSchema = z.enum(VEG_TYPES);
export type VegType = (typeof VEG_TYPES)[number];

export const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'] as const;
export const allergenSchema = z.enum(ALLERGENS);
export type Allergen = (typeof ALLERGENS)[number];

export const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'] as const;
export type City = (typeof CITIES)[number];

export const CITY_CENTROIDS: Record<City, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.968, lng: 77.5871 },
  Mumbai: { lat: 19.059, lng: 72.8782 },
  Delhi: { lat: 28.6225, lng: 77.2146 },
  Hyderabad: { lat: 17.3892, lng: 78.4804 },
  Pune: { lat: 18.5116, lng: 73.8745 },
  Chennai: { lat: 13.0689, lng: 80.2747 },
};

export const USER_CITIES = CITIES;

// ---------- errors ----------

export const ERROR_CODES = [
  'ALLERGEN_CONFLICT',
  'DIET_CONFLICT',
  'RESTAURANT_CLOSED',
  'BUDGET_EXCEEDED',
  'CART_CONFLICT',
  'CONFIRMATION_INVALID',
  'HIGH_VALUE_ACK_REQUIRED',
  'NOT_FOUND',
  'VALIDATION_ERROR',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'RATE_LIMITED',
  'EMAIL_TAKEN',
  'INVALID_CREDENTIALS',
  'INTERNAL',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const appErrorSchema = z.object({
  code: z.enum(ERROR_CODES),
  message: z.string(),
  hint: z.string(),
});
export type AppError = z.infer<typeof appErrorSchema>;

// ---------- data row schemas (dataset validation for the seed) ----------

export const restaurantRowSchema = z.object({
  id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1).max(120),
  city: z.enum(CITIES),
  cuisine: z.string().min(1).max(60),
  description: z.string().max(2000),
  lat: z.number().gte(-90).lte(90),
  lng: z.number().gte(-180).lte(180),
  rating: z.number().min(0).max(5),
  open_hours: z.string().regex(/^\d{2}:\d{2}-\d{2}:\d{2}$/),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});
export type RestaurantRow = z.infer<typeof restaurantRowSchema>;

export const dishRowSchema = z.object({
  id: z.string().regex(/^D\d{4}$/),
  restaurant_id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1).max(120),
  veg_type: vegTypeSchema,
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(allergenSchema),
  price: z.number().int().positive(),
  prep_minutes: z.number().int().min(1).max(180),
  rating: z.number().min(0).max(5),
});
export type DishRow = z.infer<typeof dishRowSchema>;

// ---------- request validation ----------

export const evalTokenRequestSchema = z
  .object({
    diet: dietSchema,
    allergens: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
    city: z.string().trim().min(1).max(60),
    budget: z.number().int().min(1).max(100000).optional(),
  })
  .strict();
export type EvalTokenRequest = z.infer<typeof evalTokenRequestSchema>;

export const signupSchema = z
  .object({
    email: z.email().max(200),
    password: z.string().min(8).max(200),
    name: z.string().trim().min(1).max(100).default('Twiggy user'),
  })
  .strict();

export const loginSchema = z
  .object({
    email: z.email().max(200),
    password: z.string().min(1).max(200),
  })
  .strict();

export const profileInputSchema = z
  .object({
    address: z.string().trim().max(300).default(''),
    city: z.string().trim().min(1).max(60),
    lat: z.number().gte(-90).lte(90).nullable().optional(),
    lng: z.number().gte(-180).lte(180).nullable().optional(),
    diet: dietSchema,
    allergens: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
    default_budget: z.number().int().min(1).max(100000).nullable().optional(),
  })
  .strict();
export type ProfileInput = z.infer<typeof profileInputSchema>;

// ---------- shared entity shapes (outputs) ----------

export const safeDescriptionSchema = z.object({
  description: z.string(),
  description_untrusted: z.literal(true),
});

export const restaurantOutSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  description: z.string(),
  description_untrusted: z.literal(true),
  lat: z.number(),
  lng: z.number(),
  rating: z.number(),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.number().int(),
});
export type RestaurantOut = z.infer<typeof restaurantOutSchema>;

export const dishOutSchema = z.object({
  id: z.string(),
  restaurant_id: z.string(),
  name: z.string(),
  veg_type: z.string(),
  jain_friendly: z.boolean(),
  spice_level: z.number().int(),
  allergens: z.array(z.string()),
  price_paise: z.number().int(),
  price: z.number(),
  prep_minutes: z.number().int(),
  rating: z.number(),
});
export type DishOut = z.infer<typeof dishOutSchema>;

// ---------- MCP tool contract (section 6) ----------

const constraintFields = {
  diet: dietSchema.optional().describe('Optional stricter diet for this request. It can only tighten the profile diet.'),
  exclude_allergens: z
    .array(z.string().trim().min(1).max(40))
    .max(20)
    .optional()
    .describe('Extra allergens to exclude for this request. They add to the profile allergens.'),
  max_total: z
    .number()
    .int()
    .min(1)
    .max(100000)
    .optional()
    .describe('Hard cap on the order total in rupees for this request. It can only lower the budget.'),
};

export const searchRestaurantsInputSchema = z.object({
  query: z.string().trim().max(120).optional().describe('Free text: restaurant name, dish name or cuisine.'),
  cuisine: z.string().trim().max(60).optional(),
  veg: z.boolean().optional().describe('true = only vegetarian dishes.'),
  max_price: z.number().int().min(1).max(100000).optional().describe('Maximum price of one dish in rupees.'),
  min_rating: z.number().min(0).max(5).optional(),
  max_eta_minutes: z.number().int().min(1).max(300).optional().describe('Maximum delivery ETA in minutes.'),
  spice_level: z.number().int().min(0).max(5).optional().describe('Minimum spice level, 0 (mild) to 5 (hot).'),
  open_now: z.boolean().optional().describe('true = only open right now (Asia/Kolkata).'),
  city: z.string().trim().max(60).optional().describe('City filter. Defaults to the profile city.'),
  page: z.number().int().min(1).max(1000).default(1),
  page_size: z.number().int().min(1).max(50).default(10),
  all_cities: z.boolean().optional().describe('Search every city when the profile city has no match.'),
  match_restaurant: z.boolean().optional().describe('True when the query is a restaurant name, so all safe dishes at that restaurant match.'),
  ...constraintFields,
});
export type SearchRestaurantsInput = z.infer<typeof searchRestaurantsInputSchema>;

export const getMenuInputSchema = z.object({
  restaurant_id: z.string().trim().min(1).max(20),
  include_unsafe: z.boolean().default(false).describe('Return all dishes, including ones that fail the safety check.'),
  page: z.number().int().min(1).max(1000).default(1),
  page_size: z.number().int().min(1).max(100).default(50),
  ...constraintFields,
});

export const addToCartInputSchema = z.object({
  dish_id: z.string().trim().min(1).max(20),
  quantity: z.number().int().min(0).max(99).describe('Line quantity. 0 with mode "set" removes the line.'),
  mode: z.enum(['add', 'set']).default('add'),
  ...constraintFields,
});

export const viewCartInputSchema = z.object({
  diet: dietSchema.optional(),
  exclude_allergens: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  max_total: z.number().int().min(1).max(100000).optional(),
});

export const previewOrderInputSchema = z.object({
  diet: dietSchema.optional(),
  exclude_allergens: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  max_total: z.number().int().min(1).max(100000).optional(),
});

export const placeOrderInputSchema = z.object({
  confirmation_id: z.string().trim().min(8).max(128),
  acknowledge_high_value: z.boolean().optional().describe('Set true only after the user separately agrees to a total above 2000 rupees.'),
});

export const trackOrderInputSchema = z.object({
  order_id: z.string().trim().min(1).max(64),
});

export const cancelOrderInputSchema = z.object({
  order_id: z.string().trim().min(1).max(64),
});

export const listOrdersInputSchema = z.object({});

// Shared output fragments
export const toolWarningSchema = z.object({
  code: z.string(),
  message: z.string(),
});
export const toolErrorOutputSchema = z.object({
  ok: z.literal(false),
  error: appErrorSchema,
});

export const cartLineOutSchema = z.object({
  dish_id: z.string(),
  name: z.string(),
  quantity: z.number().int(),
  unit_price_paise: z.number().int(),
  line_total_paise: z.number().int(),
  veg_type: z.string(),
  allergens: z.array(z.string()),
  prep_minutes: z.number().int(),
});

export const cartOutSchema = z.object({
  cart_id: z.string().nullable(),
  restaurant_id: z.string().nullable(),
  restaurant_name: z.string().nullable(),
  items: z.array(cartLineOutSchema),
  item_count: z.number().int(),
  subtotal_paise: z.number().int(),
  total_paise: z.number().int(),
  total: z.number(),
  eta_minutes: z.number().int().nullable(),
  constraints: z.object({
    diet: z.string().nullable(),
    exclude_allergens: z.array(z.string()),
    max_total_paise: z.number().int().nullable(),
  }),
  warnings: z.array(toolWarningSchema),
});
export type CartOut = z.infer<typeof cartOutSchema>;

export const searchRestaurantsOutputSchema = z.object({
  ok: z.literal(true),
  restaurants: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      city: z.string(),
      cuisine: z.string(),
      rating: z.number(),
      lat: z.number(),
      lng: z.number(),
      open_hours: z.string(),
      is_open: z.boolean(),
      open_now: z.boolean(),
      price_band: z.number().int(),
      description: z.string(),
      description_untrusted: z.literal(true),
      eta_minutes: z.number().int(),
      matching_dishes: z.array(dishOutSchema),
    }),
  ),
  matches_before_pagination: z.number().int(),
  pagination: z.object({ page: z.number().int(), page_size: z.number().int(), total_pages: z.number().int() }),
  hidden_unsafe_dishes: z.number().int(),
  suggested_query: z.string().optional(),
  diagnostics: z.record(z.string(), z.unknown()).optional(),
  applied_constraints: z.object({
    diet: z.string(),
    exclude_allergens: z.array(z.string()),
    max_total_paise: z.number().int().nullable(),
    city: z.string(),
  }),
});

export const getMenuOutputSchema = z.object({
  ok: z.literal(true),
  restaurant: restaurantOutSchema.extend({ open_now: z.boolean() }),
  dishes: z.array(dishOutSchema),
  hidden_count: z.number().int(),
  total_dishes: z.number().int(),
  pagination: z.object({ page: z.number().int(), page_size: z.number().int(), total_pages: z.number().int() }),
});

export const addToCartOutputSchema = z.object({
  ok: z.literal(true),
  cart: cartOutSchema,
});

export const viewCartOutputSchema = z.object({
  ok: z.literal(true),
  cart: cartOutSchema,
});

export const previewOrderOutputSchema = z.object({
  ok: z.literal(true),
  restaurant: z.object({ id: z.string(), name: z.string(), city: z.string() }),
  items: z.array(cartLineOutSchema),
  subtotal_paise: z.number().int(),
  delivery_fee_paise: z.number().int(),
  total_paise: z.number().int(),
  total: z.number(),
  eta_minutes: z.number().int(),
  delivery_address: z.string(),
  warnings: z.array(toolWarningSchema),
  requires_high_value_ack: z.boolean(),
  confirmation_id: z.string(),
  expires_at: z.string(),
});

export const orderOutSchema = z.object({
  id: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  status: z.enum(['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']),
  placed_at: z.string(),
  eta_minutes: z.number().int(),
  eta_at: z.string(),
  total_paise: z.number().int(),
  total: z.number(),
  delivery_address: z.string(),
  items: z.array(cartLineOutSchema),
  events: z.array(z.object({ status: z.string(), at: z.string() })),
  cancellable: z.boolean(),
});

export const placeOrderOutputSchema = z.object({
  ok: z.literal(true),
  order: orderOutSchema,
});

export const trackOrderOutputSchema = z.object({
  ok: z.literal(true),
  order: orderOutSchema,
});

export const cancelOrderOutputSchema = z.object({
  ok: z.literal(true),
  order: orderOutSchema,
});

export const listOrdersOutputSchema = z.object({
  ok: z.literal(true),
  orders: z.array(orderOutSchema),
});

export const orderStatuses = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'] as const;
export type OrderStatus = (typeof orderStatuses)[number];
