import {
  pgTable,
  serial,
  varchar,
  text,
  numeric,
  boolean,
  integer,
  date,
  timestamp,
  pgEnum,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------
export const userRoleEnum = pgEnum('user_role', ['renter', 'lister', 'admin']);
export const itemStatusEnum = pgEnum('item_status', ['active', 'inactive', 'flagged', 'removed']);
export const bookingStatusEnum = pgEnum('booking_status', [
  'pending',
  'confirmed',
  'ongoing',
  'completed',
  'rejected',
  'cancelled',
]);
export const disputeStatusEnum = pgEnum('dispute_status', ['open', 'resolved', 'dismissed']);

// ---------------------------------------------------------------------------
// Users Table
// ---------------------------------------------------------------------------
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 100 }).notNull(),
  email: varchar('email', { length: 255 }).unique().notNull(),
  passwordHash: text('password_hash').notNull(),
  role: userRoleEnum('role').default('renter').notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  avatarUrl: text('avatar_url'),
  phone: varchar('phone', { length: 30 }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// ---------------------------------------------------------------------------
// Categories Table
// ---------------------------------------------------------------------------
export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 80 }).unique().notNull(),
  slug: varchar('slug', { length: 100 }).unique().notNull(),
  icon: varchar('icon', { length: 50 }),
});

// ---------------------------------------------------------------------------
// Items Table
// ---------------------------------------------------------------------------
export const items = pgTable(
  'items',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    categoryId: integer('category_id')
      .references(() => categories.id, { onDelete: 'restrict' })
      .notNull(),
    title: varchar('title', { length: 150 }).notNull(),
    description: text('description').notNull(),
    pricePerDay: numeric('price_per_day', { precision: 10, scale: 2 }).notNull(),
    location: varchar('location', { length: 150 }).notNull(),
    status: itemStatusEnum('status').default('active').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_items_owner').on(table.ownerId),
    index('idx_items_category').on(table.categoryId),
    index('idx_items_status').on(table.status),
  ]
);

// ---------------------------------------------------------------------------
// Item Images Table
// ---------------------------------------------------------------------------
export const itemImages = pgTable(
  'item_images',
  {
    id: serial('id').primaryKey(),
    itemId: integer('item_id')
      .references(() => items.id, { onDelete: 'cascade' })
      .notNull(),
    imageUrl: text('image_url').notNull(),
    isPrimary: boolean('is_primary').default(false).notNull(),
  },
  (table) => [index('idx_item_images_item').on(table.itemId)]
);

// ---------------------------------------------------------------------------
// Availability Blocks Table
// ---------------------------------------------------------------------------
export const availabilityBlocks = pgTable(
  'availability_blocks',
  {
    id: serial('id').primaryKey(),
    itemId: integer('item_id')
      .references(() => items.id, { onDelete: 'cascade' })
      .notNull(),
    startDate: date('start_date').notNull(),
    endDate: date('end_date').notNull(),
    reason: varchar('reason', { length: 200 }),
  },
  (table) => [index('idx_blocks_item_dates').on(table.itemId, table.startDate, table.endDate)]
);

// ---------------------------------------------------------------------------
// Bookings Table
// ---------------------------------------------------------------------------
export const bookings = pgTable(
  'bookings',
  {
    id: serial('id').primaryKey(),
    itemId: integer('item_id')
      .references(() => items.id, { onDelete: 'restrict' })
      .notNull(),
    renterId: integer('renter_id')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    startDate: date('start_date').notNull(),
    endDate: date('end_date').notNull(),
    totalDays: integer('total_days').notNull(),
    subtotal: numeric('subtotal', { precision: 10, scale: 2 }).notNull(),
    serviceFee: numeric('service_fee', { precision: 10, scale: 2 }).notNull(),
    totalPrice: numeric('total_price', { precision: 10, scale: 2 }).notNull(),
    status: bookingStatusEnum('status').default('pending').notNull(),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_bookings_item').on(table.itemId, table.startDate, table.endDate),
    index('idx_bookings_renter').on(table.renterId),
    index('idx_bookings_status').on(table.status),
  ]
);

// ---------------------------------------------------------------------------
// Reviews Table
// ---------------------------------------------------------------------------
export const reviews = pgTable(
  'reviews',
  {
    id: serial('id').primaryKey(),
    bookingId: integer('booking_id')
      .unique()
      .references(() => bookings.id, { onDelete: 'cascade' })
      .notNull(),
    itemId: integer('item_id')
      .references(() => items.id, { onDelete: 'cascade' })
      .notNull(),
    reviewerId: integer('reviewer_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    rating: integer('rating').notNull(),
    comment: text('comment'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_reviews_item').on(table.itemId)]
);

// ---------------------------------------------------------------------------
// Refresh Tokens Table (Custom JWT Rotation)
// ---------------------------------------------------------------------------
export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revoked: boolean('revoked').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_refresh_user').on(table.userId)]
);

// ---------------------------------------------------------------------------
// Notifications Table
// ---------------------------------------------------------------------------
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    type: varchar('type', { length: 50 }).notNull(),
    message: text('message').notNull(),
    link: text('link'),
    isRead: boolean('is_read').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_notif_user').on(table.userId, table.isRead)]
);

// ---------------------------------------------------------------------------
// Disputes Table
// ---------------------------------------------------------------------------
export const disputes = pgTable('disputes', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull(),
  raisedBy: integer('raised_by')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  reason: text('reason').notNull(),
  status: disputeStatusEnum('status').default('open').notNull(),
  resolution: text('resolution'),
  resolvedBy: integer('resolved_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
});

// ---------------------------------------------------------------------------
// Password Reset Tokens Table
// ---------------------------------------------------------------------------
export const passwordResetTokens = pgTable('password_reset_tokens', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tokenHash: text('token_hash').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  used: boolean('used').default(false).notNull(),
});

// ---------------------------------------------------------------------------
// Saved Items (Wishlist) Table
// ---------------------------------------------------------------------------
export const savedItems = pgTable(
  'saved_items',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    itemId: integer('item_id')
      .references(() => items.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('idx_saved_user_item').on(table.userId, table.itemId)]
);
