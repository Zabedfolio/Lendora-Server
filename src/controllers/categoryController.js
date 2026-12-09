import { count, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import { categories, items } from '../db/schema.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function toSlug(name) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export const listCategories = asyncHandler(async (req, res) => {
  const rows = await db
    .select({
      id: categories.id,
      name: categories.name,
      slug: categories.slug,
      icon: categories.icon,
      itemCount: sql`COUNT(CASE WHEN ${items.status} = 'active' THEN 1 END)::int`,
    })
    .from(categories)
    .leftJoin(items, eq(categories.id, items.categoryId))
    .groupBy(categories.id)
    .orderBy(categories.name);

  res.json({ success: true, data: rows });
});

export const createCategory = asyncHandler(async (req, res) => {
  const { name, icon } = req.body;
  const slug = toSlug(name);

  const [created] = await db
    .insert(categories)
    .values({ name: name.trim(), slug, icon: icon?.trim() || null })
    .returning();

  res.status(201).json({ success: true, data: created });
});

export const updateCategory = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const { name, icon } = req.body;

  const [updated] = await db
    .update(categories)
    .set({
      ...(name ? { name: name.trim(), slug: toSlug(name) } : {}),
      ...(icon !== undefined ? { icon: icon?.trim() || null } : {}),
    })
    .where(eq(categories.id, id))
    .returning();

  if (!updated) throw new ApiError(404, 'NOT_FOUND', 'Category not found');
  res.json({ success: true, data: updated });
});

export const deleteCategory = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const [{ value: inUse }] = await db
    .select({ value: count() })
    .from(items)
    .where(eq(items.categoryId, id));

  if (Number(inUse) > 0) {
    throw new ApiError(409, 'CATEGORY_IN_USE', 'Cannot delete a category that has existing listings');
  }

  const [deleted] = await db.delete(categories).where(eq(categories.id, id)).returning();
  if (!deleted) throw new ApiError(404, 'NOT_FOUND', 'Category not found');

  res.json({ success: true, data: deleted });
});
