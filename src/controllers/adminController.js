import { and, count, desc, eq, ilike, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import { bookings, categories, disputes, items, users } from '../db/schema.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { createNotification } from '../services/notificationService.js';

export const getAdminStats = asyncHandler(async (req, res) => {
  const [{ value: totalUsers }] = await db.select({ value: count() }).from(users);
  const [{ value: totalListings }] = await db.select({ value: count() }).from(items);
  const [{ value: openDisputes }] = await db
    .select({ value: count() })
    .from(disputes)
    .where(eq(disputes.status, 'open'));

  const bookingsByStatus = await db
    .select({
      status: bookings.status,
      count: count(bookings.id),
    })
    .from(bookings)
    .groupBy(bookings.status);

  const [revenueRow] = await db
    .select({
      revenue: sql`COALESCE(SUM(${bookings.serviceFee}), 0)`,
    })
    .from(bookings)
    .where(eq(bookings.status, 'completed'));

  const monthlyBookings = await db
    .select({
      month: sql`TO_CHAR(${bookings.createdAt}, 'YYYY-MM')`,
      count: count(bookings.id),
    })
    .from(bookings)
    .groupBy(sql`TO_CHAR(${bookings.createdAt}, 'YYYY-MM')`)
    .orderBy(sql`TO_CHAR(${bookings.createdAt}, 'YYYY-MM')`);

  res.json({
    success: true,
    data: {
      totalUsers: Number(totalUsers),
      totalListings: Number(totalListings),
      openDisputes: Number(openDisputes),
      revenueEstimate: Number(revenueRow?.revenue || 0),
      bookingsByStatus: bookingsByStatus.map((b) => ({ status: b.status, count: Number(b.count) })),
      monthlyBookings: monthlyBookings.map((m) => ({ month: m.month, count: Number(m.count) })),
    },
  });
});

export const listAdminDisputes = asyncHandler(async (req, res) => {
  const status = req.query.status;
  const whereClause = status && ['open', 'resolved', 'dismissed'].includes(status)
    ? eq(disputes.status, status)
    : undefined;

  const rows = await db
    .select({
      id: disputes.id,
      bookingId: disputes.bookingId,
      raisedBy: disputes.raisedBy,
      raisedByName: users.name,
      reason: disputes.reason,
      status: disputes.status,
      resolution: disputes.resolution,
      createdAt: disputes.createdAt,
      resolvedAt: disputes.resolvedAt,
    })
    .from(disputes)
    .innerJoin(users, eq(disputes.raisedBy, users.id))
    .where(whereClause)
    .orderBy(desc(disputes.createdAt));

  res.json({ success: true, data: rows });
});

export const resolveDispute = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const { status, resolution } = req.body;

  const [updated] = await db
    .update(disputes)
    .set({
      status,
      resolution: resolution.trim(),
      resolvedBy: req.user.id,
      resolvedAt: new Date(),
    })
    .where(eq(disputes.id, id))
    .returning();

  if (!updated) throw new ApiError(404, 'NOT_FOUND', 'Dispute not found');

  await createNotification(db, {
    userId: updated.raisedBy,
    type: 'DISPUTE_UPDATED',
    message: `Your dispute #${updated.id} was marked "${status}": ${updated.resolution}`,
    link: '/my-bookings',
  });

  res.json({ success: true, data: updated });
});

export const listAdminListings = asyncHandler(async (req, res) => {
  const conditions = [];
  if (req.query.status && ['active', 'inactive', 'flagged', 'removed'].includes(req.query.status)) {
    conditions.push(eq(items.status, req.query.status));
  }
  if (req.query.q?.trim()) {
    conditions.push(ilike(items.title, `%${req.query.q.trim()}%`));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const rows = await db
    .select({
      id: items.id,
      title: items.title,
      pricePerDay: items.pricePerDay,
      location: items.location,
      status: items.status,
      createdAt: items.createdAt,
      ownerName: users.name,
      categoryName: categories.name,
    })
    .from(items)
    .innerJoin(users, eq(items.ownerId, users.id))
    .innerJoin(categories, eq(items.categoryId, categories.id))
    .where(whereClause)
    .orderBy(desc(items.createdAt));

  res.json({ success: true, data: rows });
});

export const moderateListing = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const { action } = req.body;
  const statusMap = {
    approve: 'active',
    flag: 'flagged',
    remove: 'removed',
  };

  const [updated] = await db
    .update(items)
    .set({ status: statusMap[action], updatedAt: new Date() })
    .where(eq(items.id, id))
    .returning();

  if (!updated) throw new ApiError(404, 'NOT_FOUND', 'Listing not found');

  await createNotification(db, {
    userId: updated.ownerId,
    type: 'LISTING_MODERATED',
    message: `Your listing "${updated.title}" status was updated to "${updated.status}" by an administrator.`,
    link: '/my-listings',
  });

  res.json({ success: true, data: updated });
});
