import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

const id = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => randomUUID());

export const users = pgTable('users', {
  id: id(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: text('name').notNull().default('Twiggy user'),
  isEval: boolean('is_eval').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const profiles = pgTable('profiles', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  address: text('address').notNull().default(''),
  city: text('city').notNull(),
  lat: doublePrecision('lat'),
  lng: doublePrecision('lng'),
  diet: text('diet').notNull().default('nonveg'),
  allergens: text('allergens')
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  defaultBudgetPaise: integer('default_budget_paise'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const apiTokens = pgTable(
  'api_tokens',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull().default('token'),
    tokenHash: text('token_hash').notNull().unique(),
    scopes: text('scopes')
      .array()
      .notNull()
      .default(sql`'{commerce,mcp}'::text[]`),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (t) => [index('api_tokens_user_idx').on(t.userId)],
);

export const restaurants = pgTable(
  'restaurants',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    city: text('city').notNull(),
    cuisine: text('cuisine').notNull(),
    description: text('description').notNull().default(''),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    rating: doublePrecision('rating').notNull(),
    openHours: text('open_hours').notNull(),
    isOpen: boolean('is_open').notNull().default(true),
    priceBand: integer('price_band').notNull().default(1),
  },
  (t) => [index('restaurants_city_idx').on(t.city), index('restaurants_cuisine_idx').on(t.cuisine)],
);

export const dishes = pgTable(
  'dishes',
  {
    id: text('id').primaryKey(),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    vegType: text('veg_type').notNull(),
    jainFriendly: boolean('jain_friendly').notNull().default(false),
    spiceLevel: integer('spice_level').notNull().default(0),
    allergens: text('allergens')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    pricePaise: integer('price_paise').notNull(),
    prepMinutes: integer('prep_minutes').notNull(),
    rating: doublePrecision('rating').notNull(),
  },
  (t) => [index('dishes_restaurant_idx').on(t.restaurantId), index('dishes_name_idx').on(t.name)],
);

export const carts = pgTable(
  'carts',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id').references(() => restaurants.id),
    constraintDiet: text('constraint_diet'),
    constraintExcludeAllergens: text('constraint_exclude_allergens')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    constraintMaxTotalPaise: integer('constraint_max_total_paise'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
);

export const cartItems = pgTable(
  'cart_items',
  {
    id: id(),
    cartId: text('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    dishId: text('dish_id')
      .notNull()
      .references(() => dishes.id),
    quantity: integer('quantity').notNull(),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('cart_items_cart_dish_idx').on(t.cartId, t.dishId)],
);

export const confirmations = pgTable(
  'confirmations',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    cartHash: text('cart_hash').notNull(),
    totalPaise: integer('total_paise').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    orderId: text('order_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('confirmations_user_idx').on(t.userId)],
);

export const orders = pgTable(
  'orders',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    confirmationId: text('confirmation_id'),
    cartHash: text('cart_hash').notNull(),
    totalPaise: integer('total_paise').notNull(),
    etaMinutes: integer('eta_minutes').notNull(),
    deliveryAddress: text('delivery_address').notNull().default(''),
    placedAt: timestamp('placed_at', { withTimezone: true }).notNull(),
    schedule: jsonb('schedule').$type<Array<{ status: string; at: string }>>().notNull(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('orders_user_idx').on(t.userId)],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: id(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    dishId: text('dish_id').notNull(),
    name: text('name').notNull(),
    vegType: text('veg_type').notNull(),
    jainFriendly: boolean('jain_friendly').notNull(),
    allergens: text('allergens')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    spiceLevel: integer('spice_level').notNull(),
    unitPricePaise: integer('unit_price_paise').notNull(),
    quantity: integer('quantity').notNull(),
    prepMinutes: integer('prep_minutes').notNull(),
    lineTotalPaise: integer('line_total_paise').notNull(),
  },
  (t) => [index('order_items_order_idx').on(t.orderId)],
);

export const orderEvents = pgTable(
  'order_events',
  {
    id: id(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    status: text('status').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('order_events_order_status_idx').on(t.orderId, t.status)],
);

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    conversationId: text('conversation_id').notNull(),
    role: text('role').notNull(),
    content: jsonb('content').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('chat_messages_user_idx').on(t.userId, t.conversationId)],
);

export const agentState = pgTable(
  'agent_state',
  {
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    conversationId: text('conversation_id').notNull(),
    state: jsonb('state').notNull().default({}),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('agent_state_user_conv_idx').on(t.userId, t.conversationId)],
);

export const groupOrders = pgTable(
  'group_orders',
  {
    id: id(),
    code: text('code').notNull().unique(),
    hostUserId: text('host_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    restaurantName: text('restaurant_name').notNull(),
    city: text('city').notNull(),
    status: text('status').notNull().default('open'),
    placedOrderId: text('placed_order_id'),
    previewConfirmationId: text('preview_confirmation_id'),
    previewExpiresAt: timestamp('preview_expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('group_orders_code_idx').on(t.code), index('group_orders_host_idx').on(t.hostUserId)],
);

export const groupOrderItems = pgTable(
  'group_order_items',
  {
    id: id(),
    groupOrderId: text('group_order_id')
      .notNull()
      .references(() => groupOrders.id, { onDelete: 'cascade' }),
    participantName: text('participant_name').notNull(),
    participantUserId: text('participant_user_id'),
    participantKey: text('participant_key'),
    dishId: text('dish_id')
      .notNull()
      .references(() => dishes.id),
    dishName: text('dish_name').notNull(),
    pricePaise: integer('price_paise').notNull(),
    quantity: integer('quantity').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('group_order_items_group_idx').on(t.groupOrderId),
    index('group_order_items_participant_idx').on(t.participantUserId),
    index('group_order_items_key_idx').on(t.participantKey),
  ],
);

/** Guests joining a group order with their diet/allergens; token_hash identifies the httpOnly cookie token. */
export const groupParticipants = pgTable(
  'group_participants',
  {
    id: id(),
    groupOrderId: text('group_order_id')
      .notNull()
      .references(() => groupOrders.id, { onDelete: 'cascade' }),
    participantKey: text('participant_key').notNull(),
    participantUserId: text('participant_user_id'),
    participantName: text('participant_name').notNull(),
    diet: text('diet').notNull(),
    allergens: text('allergens')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    tokenHash: text('token_hash'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('group_participants_group_key_idx').on(t.groupOrderId, t.participantKey),
    index('group_participants_token_idx').on(t.tokenHash),
  ],
);
