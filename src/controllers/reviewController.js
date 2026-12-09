import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { bookings, items, reviews } from '../db/schema.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { createNotification } from '../services/notificationService.js';

export const createReview = asyncHandler(async (req, res) => {
  const { bookingId, rating, comment } = req.body;

  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.id, Number(bookingId)))
    .limit(1);

  if (!booking) throw new ApiError(404, 'NOT_FOUND', 'Booking not found');
  if (booking.renterId !== req.user.id) {
    throw new ApiError(403, 'FORBIDDEN', 'Only the renter of this booking can leave a review');
  }
  if (booking.status !== 'completed') {
    throw new ApiError(409, 'BOOKING_NOT_COMPLETED', 'You can only review a completed booking');
  }

  const existing = await db
    .select({ id: reviews.id })
    .from(reviews)
    .where(eq(reviews.bookingId, booking.id))
    .limit(1);

  if (existing.length > 0) {
    throw new ApiError(409, 'ALREADY_REVIEWED', 'You have already reviewed this booking');
  }

  const [item] = await db.select().from(items).where(eq(items.id, booking.itemId)).limit(1);

  const created = await db.transaction(async (tx) => {
    const [review] = await tx
      .insert(reviews)
      .values({
        bookingId: booking.id,
        itemId: booking.itemId,
        reviewerId: req.user.id,
        rating: Number(rating),
        comment: comment?.trim() || null,
      })
      .returning();

    if (item) {
      await createNotification(tx, {
        userId: item.ownerId,
        type: 'NEW_REVIEW',
        message: `${req.user.name} left a ${rating}-star review on "${item.title}".`,
        link: `/items/${item.id}`,
      });
    }

    return review;
  });

  res.status(201).json({ success: true, data: created });
});
