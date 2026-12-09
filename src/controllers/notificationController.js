import { and, count, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { notifications } from '../db/schema.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listNotifications = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const offset = (page - 1) * limit;

  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, req.user.id))
    .orderBy(desc(notifications.createdAt))
    .limit(limit)
    .offset(offset);

  const [{ value: total }] = await db
    .select({ value: count() })
    .from(notifications)
    .where(eq(notifications.userId, req.user.id));

  res.json({
    success: true,
    data: rows,
    meta: { page, limit, total: Number(total), totalPages: Math.ceil(Number(total) / limit) },
  });
});

export const getUnreadCount = asyncHandler(async (req, res) => {
  const [{ value }] = await db
    .select({ value: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, req.user.id), eq(notifications.isRead, false)));

  res.json({ success: true, data: { count: Number(value) } });
});

export const markAsRead = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const [updated] = await db
    .update(notifications)
    .set({ isRead: true })
    .where(and(eq(notifications.id, id), eq(notifications.userId, req.user.id)))
    .returning();

  if (!updated) throw new ApiError(404, 'NOT_FOUND', 'Notification not found');
  res.json({ success: true, data: updated });
});

export const markAllAsRead = asyncHandler(async (req, res) => {
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(and(eq(notifications.userId, req.user.id), eq(notifications.isRead, false)));

  res.json({ success: true, data: { message: 'All notifications marked as read' } });
});
