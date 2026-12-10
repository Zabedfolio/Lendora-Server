import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import { categories, items, reviews, savedItems, users } from '../db/schema.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getSavedItems = asyncHandler(async (req, res) => {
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
      savedAt: savedItems.createdAt,
      ownerName: users.name,
      avgRating: avgRatingExpr,
      reviewCount: reviewCountExpr,
      primaryImage: sql`(SELECT image_url FROM item_images WHERE item_id = ${items.id} ORDER BY is_primary DESC, id ASC LIMIT 1)`,
    })
    .from(savedItems)
    .innerJoin(items, eq(savedItems.itemId, items.id))
    .innerJoin(categories, eq(items.categoryId, categories.id))
    .innerJoin(users, eq(items.ownerId, users.id))
    .leftJoin(reviews, eq(items.id, reviews.itemId))
    .where(and(eq(savedItems.userId, req.user.id), eq(items.status, 'active')))
    .groupBy(savedItems.id, items.id, categories.id, users.id)
    .orderBy(desc(savedItems.createdAt));

  res.json({
    success: true,
    data: rows.map((r) => ({ ...r, avgRating: Number(r.avgRating) })),
  });
});

export const toggleSavedItem = asyncHandler(async (req, res) => {
  const itemId = Number(req.params.itemId);

  const [item] = await db
    .select({ id: items.id })
    .from(items)
    .where(eq(items.id, itemId))
    .limit(1);

  if (!item) {
    throw new ApiError(404, 'NOT_FOUND', 'Item not found');
  }

  const [existing] = await db
    .select({ id: savedItems.id })
    .from(savedItems)
    .where(and(eq(savedItems.userId, req.user.id), eq(savedItems.itemId, itemId)))
    .limit(1);

  if (existing) {
    await db.delete(savedItems).where(eq(savedItems.id, existing.id));
    return res.json({ success: true, data: { saved: false } });
  }

  await db.insert(savedItems).values({ userId: req.user.id, itemId });
  return res.json({ success: true, data: { saved: true } });
});
