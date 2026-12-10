import fs from 'node:fs/promises';
import path from 'node:path';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  lte,
  ne,
  notExists,
  or,
  sql,
} from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  availabilityBlocks,
  bookings,
  categories,
  itemImages,
  items,
  reviews,
  users,
} from '../db/schema.js';
import { ApiError } from '../utils/ApiError.js';
import { hasConfirmedBookingOverlap } from './availabilityService.js';

export async function listPublicItems(query) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 12));
  const offset = (page - 1) * limit;

  const conditions = [eq(items.status, 'active')];

  if (query.q?.trim()) {
    const term = `%${query.q.trim()}%`;
    conditions.push(or(ilike(items.title, term), ilike(items.description, term)));
  }

  if (query.category?.trim()) {
    const cat = query.category.trim();
    if (/^\d+$/.test(cat)) {
      conditions.push(eq(items.categoryId, Number(cat)));
    } else {
      const [foundCat] = await db
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.slug, cat))
        .limit(1);
      if (foundCat) {
        conditions.push(eq(items.categoryId, foundCat.id));
      } else {
        return { data: [], meta: { page, limit, total: 0, totalPages: 0 } };
      }
    }
  }

  if (query.location?.trim()) {
    conditions.push(ilike(items.location, `%${query.location.trim()}%`));
  }

  if (query.minPrice !== undefined && query.minPrice !== '') {
    conditions.push(gte(items.pricePerDay, String(Number(query.minPrice))));
  }

  if (query.maxPrice !== undefined && query.maxPrice !== '') {
    conditions.push(lte(items.pricePerDay, String(Number(query.maxPrice))));
  }

  // Date-range availability filter
  if (query.startDate && query.endDate) {
    const start = query.startDate;
    const end = query.endDate;
    conditions.push(
      notExists(
        db
          .select({ id: bookings.id })
          .from(bookings)
          .where(
            and(
              eq(bookings.itemId, items.id),
              inArray(bookings.status, ['confirmed', 'ongoing']),
              lte(bookings.startDate, end),
              gte(bookings.endDate, start)
            )
          )
      )
    );
    conditions.push(
      notExists(
        db
          .select({ id: availabilityBlocks.id })
          .from(availabilityBlocks)
          .where(
            and(
              eq(availabilityBlocks.itemId, items.id),
              lte(availabilityBlocks.startDate, end),
              gte(availabilityBlocks.endDate, start)
            )
          )
      )
    );
  }

  const whereClause = and(...conditions);

  const avgRatingExpr = sql`COALESCE(ROUND(AVG(${reviews.rating})::numeric, 2), 0)`;
  const reviewCountExpr = sql`COUNT(DISTINCT ${reviews.id})::int`;

  let orderClause = desc(items.createdAt);
  if (query.sort === 'price_asc') orderClause = asc(items.pricePerDay);
  else if (query.sort === 'price_desc') orderClause = desc(items.pricePerDay);
  else if (query.sort === 'rating') orderClause = desc(avgRatingExpr);

  const rows = await db
    .select({
      id: items.id,
      ownerId: items.ownerId,
      categoryId: items.categoryId,
      categoryName: categories.name,
      categorySlug: categories.slug,
      title: items.title,
      description: items.description,
      pricePerDay: items.pricePerDay,
      location: items.location,
      status: items.status,
      createdAt: items.createdAt,
      ownerName: users.name,
      avgRating: avgRatingExpr,
      reviewCount: reviewCountExpr,
      primaryImage: sql`(SELECT image_url FROM item_images WHERE item_id = ${items.id} ORDER BY is_primary DESC, id ASC LIMIT 1)`,
    })
    .from(items)
    .innerJoin(categories, eq(items.categoryId, categories.id))
    .innerJoin(users, eq(items.ownerId, users.id))
    .leftJoin(reviews, eq(items.id, reviews.itemId))
    .where(whereClause)
    .groupBy(items.id, categories.id, users.id)
    .orderBy(orderClause)
    .limit(limit)
    .offset(offset);

  const [{ value: total }] = await db.select({ value: count() }).from(items).where(whereClause);

  return {
    data: rows.map((r) => ({ ...r, avgRating: Number(r.avgRating) })),
    meta: {
      page,
      limit,
      total: Number(total),
      totalPages: Math.ceil(Number(total) / limit),
    },
  };
}

export async function getItemDetail(itemId) {
  const [item] = await db
    .select({
      id: items.id,
      ownerId: items.ownerId,
      categoryId: items.categoryId,
      categoryName: categories.name,
      categorySlug: categories.slug,
      title: items.title,
      description: items.description,
      pricePerDay: items.pricePerDay,
      location: items.location,
      status: items.status,
      createdAt: items.createdAt,
      updatedAt: items.updatedAt,
      ownerName: users.name,
      ownerAvatar: users.avatarUrl,
      ownerJoinedAt: users.createdAt,
    })
    .from(items)
    .innerJoin(categories, eq(items.categoryId, categories.id))
    .innerJoin(users, eq(items.ownerId, users.id))
    .where(and(eq(items.id, itemId), ne(items.status, 'removed')))
    .limit(1);

  if (!item) throw new ApiError(404, 'NOT_FOUND', 'Item not found');

  const images = await db
    .select()
    .from(itemImages)
    .where(eq(itemImages.itemId, itemId))
    .orderBy(desc(itemImages.isPrimary), asc(itemImages.id));

  const [ratingStats] = await db
    .select({
      avgRating: sql`COALESCE(ROUND(AVG(${reviews.rating})::numeric, 2), 0)`,
      reviewCount: count(reviews.id),
    })
    .from(reviews)
    .where(eq(reviews.itemId, itemId));

  return {
    ...item,
    images,
    avgRating: Number(ratingStats?.avgRating || 0),
    reviewCount: Number(ratingStats?.reviewCount || 0),
  };
}

export async function listMyItems(ownerId) {
  const rows = await db
    .select({
      id: items.id,
      categoryId: items.categoryId,
      categoryName: categories.name,
      title: items.title,
      description: items.description,
      pricePerDay: items.pricePerDay,
      location: items.location,
      status: items.status,
      createdAt: items.createdAt,
      primaryImage: sql`(SELECT image_url FROM item_images WHERE item_id = ${items.id} ORDER BY is_primary DESC, id ASC LIMIT 1)`,
    })
    .from(items)
    .innerJoin(categories, eq(items.categoryId, categories.id))
    .where(and(eq(items.ownerId, ownerId), ne(items.status, 'removed')))
    .orderBy(desc(items.createdAt));

  return rows;
}

export async function createItem(user, payload) {
  const [cat] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.id, Number(payload.categoryId)))
    .limit(1);
  if (!cat) throw new ApiError(400, 'INVALID_CATEGORY', 'Selected category does not exist');

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(items)
      .values({
        ownerId: user.id,
        categoryId: Number(payload.categoryId),
        title: payload.title.trim(),
        description: payload.description.trim(),
        pricePerDay: Number(payload.pricePerDay).toFixed(2),
        location: payload.location.trim(),
        status: 'active',
      })
      .returning();

    let promotedToLister = false;
    if (user.role === 'renter') {
      await tx
        .update(users)
        .set({ role: 'lister', updatedAt: new Date() })
        .where(eq(users.id, user.id));
      promotedToLister = true;
    }

    return { item: created, promotedToLister };
  });
}

export async function updateItem(itemId, user, payload) {
  const [existing] = await db.select().from(items).where(eq(items.id, itemId)).limit(1);
  if (!existing || existing.status === 'removed') {
    throw new ApiError(404, 'NOT_FOUND', 'Item not found');
  }
  if (existing.ownerId !== user.id && user.role !== 'admin') {
    throw new ApiError(403, 'FORBIDDEN', 'You can only edit your own listings');
  }

  const updates = { updatedAt: new Date() };
  if (payload.title !== undefined) updates.title = payload.title.trim();
  if (payload.description !== undefined) updates.description = payload.description.trim();
  if (payload.pricePerDay !== undefined) updates.pricePerDay = Number(payload.pricePerDay).toFixed(2);
  if (payload.location !== undefined) updates.location = payload.location.trim();
  if (payload.categoryId !== undefined) updates.categoryId = Number(payload.categoryId);
  if (payload.status !== undefined && ['active', 'inactive'].includes(payload.status)) {
    updates.status = payload.status;
  }

  const [updated] = await db.update(items).set(updates).where(eq(items.id, itemId)).returning();
  return updated;
}

export async function softDeleteItem(itemId, user) {
  const [existing] = await db.select().from(items).where(eq(items.id, itemId)).limit(1);
  if (!existing || existing.status === 'removed') {
    throw new ApiError(404, 'NOT_FOUND', 'Item not found');
  }
  if (existing.ownerId !== user.id && user.role !== 'admin') {
    throw new ApiError(403, 'FORBIDDEN', 'You can only delete your own listings');
  }

  const activeBookings = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.itemId, itemId), inArray(bookings.status, ['pending', 'confirmed', 'ongoing'])))
    .limit(1);

  if (activeBookings.length > 0) {
    throw new ApiError(
      409,
      'ITEM_HAS_ACTIVE_BOOKINGS',
      'Cannot delete an item with pending, confirmed, or ongoing bookings'
    );
  }

  const [deleted] = await db
    .update(items)
    .set({ status: 'removed', updatedAt: new Date() })
    .where(eq(items.id, itemId))
    .returning();

  return deleted;
}

export async function addItemImages(itemId, user, files) {
  const [existing] = await db.select().from(items).where(eq(items.id, itemId)).limit(1);
  if (!existing || existing.status === 'removed') throw new ApiError(404, 'NOT_FOUND', 'Item not found');
  if (existing.ownerId !== user.id && user.role !== 'admin') {
    throw new ApiError(403, 'FORBIDDEN', 'You can only upload images to your own listings');
  }

  if (!files || files.length === 0) {
    throw new ApiError(400, 'NO_FILES', 'Please attach at least one image');
  }

  const currentImages = await db.select().from(itemImages).where(eq(itemImages.itemId, itemId));
  if (currentImages.length + files.length > 8) {
    throw new ApiError(400, 'MAX_IMAGES_EXCEEDED', 'An item can have at most 8 images');
  }

  const hasPrimary = currentImages.some((img) => img.isPrimary);

  const values = files.map((file, idx) => ({
    itemId,
    imageUrl: `/uploads/${file.filename}`,
    isPrimary: !hasPrimary && idx === 0,
  }));

  return db.insert(itemImages).values(values).returning();
}

export async function removeItemImage(itemId, imageId, user) {
  const [existing] = await db.select().from(items).where(eq(items.id, itemId)).limit(1);
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Item not found');
  if (existing.ownerId !== user.id && user.role !== 'admin') {
    throw new ApiError(403, 'FORBIDDEN', 'Forbidden');
  }

  const [deleted] = await db
    .delete(itemImages)
    .where(and(eq(itemImages.id, imageId), eq(itemImages.itemId, itemId)))
    .returning();

  if (!deleted) throw new ApiError(404, 'NOT_FOUND', 'Image not found');

  if (deleted.imageUrl.startsWith('/uploads/')) {
    const filePath = path.resolve(process.cwd(), deleted.imageUrl.slice(1));
    await fs.unlink(filePath).catch(() => {});
  }

  if (deleted.isPrimary) {
    const [nextImg] = await db
      .select()
      .from(itemImages)
      .where(eq(itemImages.itemId, itemId))
      .orderBy(asc(itemImages.id))
      .limit(1);
    if (nextImg) {
      await db.update(itemImages).set({ isPrimary: true }).where(eq(itemImages.id, nextImg.id));
    }
  }

  return deleted;
}

export async function setPrimaryImage(itemId, imageId, user) {
  const [existing] = await db.select().from(items).where(eq(items.id, itemId)).limit(1);
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Item not found');
  if (existing.ownerId !== user.id && user.role !== 'admin') {
    throw new ApiError(403, 'FORBIDDEN', 'Forbidden');
  }

  return db.transaction(async (tx) => {
    await tx.update(itemImages).set({ isPrimary: false }).where(eq(itemImages.itemId, itemId));
    const [updated] = await tx
      .update(itemImages)
      .set({ isPrimary: true })
      .where(and(eq(itemImages.id, imageId), eq(itemImages.itemId, itemId)))
      .returning();
    if (!updated) throw new ApiError(404, 'NOT_FOUND', 'Image not found');
    return updated;
  });
}

export async function addAvailabilityBlock(itemId, user, { startDate, endDate, reason }) {
  const [existing] = await db.select().from(items).where(eq(items.id, itemId)).limit(1);
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Item not found');
  if (existing.ownerId !== user.id && user.role !== 'admin') {
    throw new ApiError(403, 'FORBIDDEN', 'Forbidden');
  }
  if (endDate < startDate) {
    throw new ApiError(400, 'INVALID_DATES', 'End date must be on or after start date');
  }

  const overlapsBooking = await hasConfirmedBookingOverlap(db, itemId, startDate, endDate);
  if (overlapsBooking) {
    throw new ApiError(409, 'BOOKING_OVERLAP', 'Cannot block dates that overlap a confirmed or ongoing booking');
  }

  const [created] = await db
    .insert(availabilityBlocks)
    .values({ itemId, startDate, endDate, reason: reason?.trim() || null })
    .returning();

  return created;
}

export async function removeAvailabilityBlock(itemId, blockId, user) {
  const [existing] = await db.select().from(items).where(eq(items.id, itemId)).limit(1);
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Item not found');
  if (existing.ownerId !== user.id && user.role !== 'admin') {
    throw new ApiError(403, 'FORBIDDEN', 'Forbidden');
  }

  const [deleted] = await db
    .delete(availabilityBlocks)
    .where(and(eq(availabilityBlocks.id, blockId), eq(availabilityBlocks.itemId, itemId)))
    .returning();

  if (!deleted) throw new ApiError(404, 'NOT_FOUND', 'Availability block not found');
  return deleted;
}

export async function getPriceSuggestion(categoryId, location) {
  const baseCondition = and(eq(items.status, 'active'), eq(items.categoryId, categoryId));

  let whereCondition = baseCondition;
  if (location?.trim()) {
    const locationCondition = and(baseCondition, ilike(items.location, `%${location.trim()}%`));
    const [{ value: localCount }] = await db
      .select({ value: count() })
      .from(items)
      .where(locationCondition);

    if (Number(localCount) >= 2) {
      whereCondition = locationCondition;
    }
  }

  const [stats] = await db
    .select({
      minPrice: sql`MIN(${items.pricePerDay})`,
      maxPrice: sql`MAX(${items.pricePerDay})`,
      suggestedPrice: sql`PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY ${items.pricePerDay})`,
      sampleSize: sql`COUNT(*)::int`,
    })
    .from(items)
    .where(whereCondition);

  const sampleSize = Number(stats?.sampleSize || 0);
  if (sampleSize === 0) {
    return {
      minPrice: null,
      maxPrice: null,
      suggestedPrice: null,
      sampleSize: 0,
    };
  }

  return {
    minPrice: Number(Number(stats.minPrice).toFixed(2)),
    maxPrice: Number(Number(stats.maxPrice).toFixed(2)),
    suggestedPrice: Number(Number(stats.suggestedPrice).toFixed(2)),
    sampleSize,
  };
}

export async function getSimilarItems(itemId) {
  const [target] = await db
    .select({ id: items.id, categoryId: items.categoryId })
    .from(items)
    .where(eq(items.id, itemId))
    .limit(1);

  if (!target) {
    throw new ApiError(404, 'NOT_FOUND', 'Item not found');
  }

  const avgRatingExpr = sql`COALESCE(ROUND(AVG(${reviews.rating})::numeric, 2), 0)`;
  const reviewCountExpr = sql`COUNT(DISTINCT ${reviews.id})::int`;

  const rows = await db
    .select({
      id: items.id,
      ownerId: items.ownerId,
      categoryId: items.categoryId,
      categoryName: categories.name,
      categorySlug: categories.slug,
      title: items.title,
      description: items.description,
      pricePerDay: items.pricePerDay,
      location: items.location,
      status: items.status,
      createdAt: items.createdAt,
      ownerName: users.name,
      avgRating: avgRatingExpr,
      reviewCount: reviewCountExpr,
      primaryImage: sql`(SELECT image_url FROM item_images WHERE item_id = ${items.id} ORDER BY is_primary DESC, id ASC LIMIT 1)`,
    })
    .from(items)
    .innerJoin(categories, eq(items.categoryId, categories.id))
    .innerJoin(users, eq(items.ownerId, users.id))
    .leftJoin(reviews, eq(items.id, reviews.itemId))
    .where(
      and(
        eq(items.categoryId, target.categoryId),
        ne(items.id, target.id),
        eq(items.status, 'active')
      )
    )
    .groupBy(items.id, categories.id, users.id)
    .orderBy(desc(avgRatingExpr), desc(items.createdAt))
    .limit(4);

  return rows.map((r) => ({ ...r, avgRating: Number(r.avgRating) }));
}
