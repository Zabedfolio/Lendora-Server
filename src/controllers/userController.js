import { and, count, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import { users, items, reviews, refreshTokens } from '../db/schema.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getPublicProfile = asyncHandler(async (req, res) => {
  const userId = Number(req.params.id);
  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      avatarUrl: users.avatarUrl,
      role: users.role,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.isActive, true)))
    .limit(1);

  if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found');

  const [{ value: listingsCount }] = await db
    .select({ value: count() })
    .from(items)
    .where(and(eq(items.ownerId, userId), eq(items.status, 'active')));

  const [ratingStats] = await db
    .select({
      avgRating: sql`COALESCE(ROUND(AVG(${reviews.rating})::numeric, 2), 0)`,
      reviewCount: count(reviews.id),
    })
    .from(reviews)
    .innerJoin(items, eq(reviews.itemId, items.id))
    .where(eq(items.ownerId, userId));

  res.json({
    success: true,
    data: {
      ...user,
      listingsCount: Number(listingsCount),
      avgRating: Number(ratingStats?.avgRating || 0),
      reviewCount: Number(ratingStats?.reviewCount || 0),
    },
  });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const userId = Number(req.params.id);
  if (req.user.id !== userId && req.user.role !== 'admin') {
    throw new ApiError(403, 'FORBIDDEN', 'You can only update your own profile');
  }

  const { name, phone, avatarUrl } = req.body;
  const [updated] = await db
    .update(users)
    .set({
      ...(name !== undefined ? { name: name.trim() } : {}),
      ...(phone !== undefined ? { phone: phone?.trim() || null } : {}),
      ...(avatarUrl !== undefined ? { avatarUrl: avatarUrl?.trim() || null } : {}),
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId))
    .returning({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      isActive: users.isActive,
      avatarUrl: users.avatarUrl,
      phone: users.phone,
      createdAt: users.createdAt,
    });

  if (!updated) throw new ApiError(404, 'NOT_FOUND', 'User not found');
  res.json({ success: true, data: { user: updated } });
});

export const listUsers = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 15));
  const offset = (page - 1) * limit;
  const search = req.query.q?.trim();
  const role = req.query.role?.trim();

  const conditions = [];
  if (search) {
    conditions.push(or(ilike(users.name, `%${search}%`), ilike(users.email, `%${search}%`)));
  }
  if (role && ['renter', 'lister', 'admin'].includes(role)) {
    conditions.push(eq(users.role, role));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      isActive: users.isActive,
      avatarUrl: users.avatarUrl,
      phone: users.phone,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(whereClause)
    .orderBy(desc(users.createdAt))
    .limit(limit)
    .offset(offset);

  const [{ value: total }] = await db.select({ value: count() }).from(users).where(whereClause);

  res.json({
    success: true,
    data: rows,
    meta: { page, limit, total: Number(total), totalPages: Math.ceil(Number(total) / limit) },
  });
});

export const updateUserRole = asyncHandler(async (req, res) => {
  const userId = Number(req.params.id);
  const { role } = req.body;

  if (req.user.id === userId && role !== 'admin') {
    throw new ApiError(409, 'SELF_DEMOTION_BLOCKED', 'Admins cannot demote themselves');
  }

  const [updated] = await db
    .update(users)
    .set({ role, updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning({ id: users.id, name: users.name, email: users.email, role: users.role, isActive: users.isActive });

  if (!updated) throw new ApiError(404, 'NOT_FOUND', 'User not found');
  res.json({ success: true, data: updated });
});

export const updateUserStatus = asyncHandler(async (req, res) => {
  const userId = Number(req.params.id);
  const { isActive } = req.body;

  if (req.user.id === userId && isActive === false) {
    throw new ApiError(409, 'SELF_DEACTIVATE_BLOCKED', 'Admins cannot deactivate themselves');
  }

  const [updated] = await db
    .update(users)
    .set({ isActive: Boolean(isActive), updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning({ id: users.id, name: users.name, email: users.email, role: users.role, isActive: users.isActive });

  if (!updated) throw new ApiError(404, 'NOT_FOUND', 'User not found');

  if (!updated.isActive) {
    await db.update(refreshTokens).set({ revoked: true }).where(eq(refreshTokens.userId, userId));
  }

  res.json({ success: true, data: updated });
});

export const deleteUser = asyncHandler(async (req, res) => {
  const userId = Number(req.params.id);
  if (req.user.id === userId) {
    throw new ApiError(409, 'SELF_DELETE_BLOCKED', 'Admins cannot deactivate themselves');
  }

  const [updated] = await db
    .update(users)
    .set({ isActive: false, updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning({ id: users.id, isActive: users.isActive });

  if (!updated) throw new ApiError(404, 'NOT_FOUND', 'User not found');
  await db.update(refreshTokens).set({ revoked: true }).where(eq(refreshTokens.userId, userId));
  res.json({ success: true, data: updated });
});
