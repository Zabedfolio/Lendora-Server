import { and, count, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import { bookings, items } from '../db/schema.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getListerStats = asyncHandler(async (req, res) => {
  const ownerId = req.user.id;

  const [earningsRow] = await db
    .select({
      totalEarnings: sql`COALESCE(SUM(${bookings.subtotal}), 0)`,
      completedCount: count(bookings.id),
    })
    .from(bookings)
    .innerJoin(items, eq(bookings.itemId, items.id))
    .where(and(eq(items.ownerId, ownerId), eq(bookings.status, 'completed')));

  const [{ value: pendingRequests }] = await db
    .select({ value: count() })
    .from(bookings)
    .innerJoin(items, eq(bookings.itemId, items.id))
    .where(and(eq(items.ownerId, ownerId), eq(bookings.status, 'pending')));

  const [{ value: activeListings }] = await db
    .select({ value: count() })
    .from(items)
    .where(and(eq(items.ownerId, ownerId), eq(items.status, 'active')));

  const topListings = await db
    .select({
      id: items.id,
      title: items.title,
      pricePerDay: items.pricePerDay,
      bookingCount: count(bookings.id),
      revenue: sql`COALESCE(SUM(CASE WHEN ${bookings.status} = 'completed' THEN ${bookings.subtotal} ELSE 0 END), 0)`,
    })
    .from(items)
    .leftJoin(bookings, eq(items.id, bookings.itemId))
    .where(and(eq(items.ownerId, ownerId), eq(items.status, 'active')))
    .groupBy(items.id)
    .orderBy(desc(count(bookings.id)))
    .limit(5);

  res.json({
    success: true,
    data: {
      totalEarnings: Number(earningsRow?.totalEarnings || 0),
      completedBookings: Number(earningsRow?.completedCount || 0),
      pendingRequests: Number(pendingRequests || 0),
      activeListings: Number(activeListings || 0),
      topListings: topListings.map((l) => ({
        ...l,
        bookingCount: Number(l.bookingCount),
        revenue: Number(l.revenue),
      })),
    },
  });
});
