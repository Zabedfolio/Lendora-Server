import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { bookings, disputes, items } from '../db/schema.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const createDispute = asyncHandler(async (req, res) => {
  const { bookingId, reason } = req.body;

  const [booking] = await db
    .select({
      id: bookings.id,
      renterId: bookings.renterId,
      ownerId: items.ownerId,
    })
    .from(bookings)
    .innerJoin(items, eq(bookings.itemId, items.id))
    .where(eq(bookings.id, Number(bookingId)))
    .limit(1);

  if (!booking) throw new ApiError(404, 'NOT_FOUND', 'Booking not found');

  if (booking.renterId !== req.user.id && booking.ownerId !== req.user.id) {
    throw new ApiError(403, 'FORBIDDEN', 'Only parties to this booking can open a dispute');
  }

  const [created] = await db
    .insert(disputes)
    .values({
      bookingId: booking.id,
      raisedBy: req.user.id,
      reason: reason.trim(),
      status: 'open',
    })
    .returning();

  res.status(201).json({ success: true, data: created });
});
