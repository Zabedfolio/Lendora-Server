import { and, desc, eq, gte, inArray, lte, ne, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import { bookings, items, reviews, users } from '../db/schema.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { calculateBookingPrice, calculateInclusiveDays, getTodayUtcString } from '../utils/pricing.js';
import { isRangeAvailable } from './availabilityService.js';
import { createNotification } from './notificationService.js';

export const TRANSITIONS = {
  pending: ['confirmed', 'rejected', 'cancelled'],
  confirmed: ['cancelled', 'ongoing'],
  ongoing: ['completed'],
  completed: [],
  rejected: [],
  cancelled: [],
};

export function isValidTransition(fromStatus, toStatus) {
  return (TRANSITIONS[fromStatus] || []).includes(toStatus);
}

/**
 * Lazily promotes confirmed bookings whose startDate <= today to ongoing.
 */
async function syncOngoingBookings(userId) {
  const today = getTodayUtcString();
  await db
    .update(bookings)
    .set({ status: 'ongoing', updatedAt: new Date() })
    .where(
      and(
        eq(bookings.status, 'confirmed'),
        lte(bookings.startDate, today),
        eq(bookings.renterId, userId)
      )
    );
}

export async function createBooking(renter, { itemId, startDate, endDate, note }) {
  const today = getTodayUtcString();
  if (startDate < today) {
    throw new ApiError(400, 'INVALID_DATES', 'Start date cannot be in the past');
  }
  if (endDate < startDate) {
    throw new ApiError(400, 'INVALID_DATES', 'End date must be on or after start date');
  }

  const totalDays = calculateInclusiveDays(startDate, endDate);
  if (totalDays > 90) {
    throw new ApiError(400, 'MAX_DURATION_EXCEEDED', 'Rental duration cannot exceed 90 days');
  }

  const [item] = await db.select().from(items).where(eq(items.id, Number(itemId))).limit(1);
  if (!item || item.status !== 'active') {
    throw new ApiError(404, 'ITEM_UNAVAILABLE', 'Listing not found or not active');
  }

  if (item.ownerId === renter.id) {
    throw new ApiError(400, 'SELF_BOOKING', 'You cannot rent your own listing');
  }

  const available = await isRangeAvailable(db, item.id, startDate, endDate);
  if (!available) {
    throw new ApiError(409, 'DATES_UNAVAILABLE', 'Selected dates are already booked or blocked');
  }

  const pricing = calculateBookingPrice(item.pricePerDay, startDate, endDate, env.serviceFeePercent);

  const created = await db.transaction(async (tx) => {
    const [booking] = await tx
      .insert(bookings)
      .values({
        itemId: item.id,
        renterId: renter.id,
        startDate,
        endDate,
        totalDays: pricing.totalDays,
        subtotal: pricing.subtotal,
        serviceFee: pricing.serviceFee,
        totalPrice: pricing.totalPrice,
        status: 'pending',
        note: note?.trim() || null,
      })
      .returning();

    await createNotification(tx, {
      userId: item.ownerId,
      type: 'BOOKING_REQUESTED',
      message: `${renter.name} requested to rent "${item.title}" (${startDate} to ${endDate}).`,
      link: '/my-bookings',
    });

    return booking;
  });

  return created;
}

export async function listMyBookings(renterId, statusFilter) {
  await syncOngoingBookings(renterId);

  const conditions = [eq(bookings.renterId, renterId)];
  if (statusFilter) conditions.push(eq(bookings.status, statusFilter));

  const rows = await db
    .select({
      id: bookings.id,
      itemId: bookings.itemId,
      renterId: bookings.renterId,
      startDate: bookings.startDate,
      endDate: bookings.endDate,
      totalDays: bookings.totalDays,
      subtotal: bookings.subtotal,
      serviceFee: bookings.serviceFee,
      totalPrice: bookings.totalPrice,
      status: bookings.status,
      note: bookings.note,
      createdAt: bookings.createdAt,
      itemTitle: items.title,
      itemLocation: items.location,
      pricePerDay: items.pricePerDay,
      ownerId: items.ownerId,
      ownerName: users.name,
      primaryImage: sql`(SELECT image_url FROM item_images WHERE item_id = ${items.id} ORDER BY is_primary DESC, id ASC LIMIT 1)`,
      hasReview: sql`(${reviews.id} IS NOT NULL)`,
    })
    .from(bookings)
    .innerJoin(items, eq(bookings.itemId, items.id))
    .innerJoin(users, eq(items.ownerId, users.id))
    .leftJoin(reviews, eq(bookings.id, reviews.bookingId))
    .where(and(...conditions))
    .orderBy(desc(bookings.createdAt));

  return rows;
}

export async function listReceivedBookings(ownerId, statusFilter) {
  const today = getTodayUtcString();
  await db
    .update(bookings)
    .set({ status: 'ongoing', updatedAt: new Date() })
    .where(
      and(
        eq(bookings.status, 'confirmed'),
        lte(bookings.startDate, today),
        inArray(
          bookings.itemId,
          db.select({ id: items.id }).from(items).where(eq(items.ownerId, ownerId))
        )
      )
    );

  const conditions = [eq(items.ownerId, ownerId)];
  if (statusFilter) conditions.push(eq(bookings.status, statusFilter));

  const rows = await db
    .select({
      id: bookings.id,
      itemId: bookings.itemId,
      renterId: bookings.renterId,
      startDate: bookings.startDate,
      endDate: bookings.endDate,
      totalDays: bookings.totalDays,
      subtotal: bookings.subtotal,
      serviceFee: bookings.serviceFee,
      totalPrice: bookings.totalPrice,
      status: bookings.status,
      note: bookings.note,
      createdAt: bookings.createdAt,
      itemTitle: items.title,
      renterName: users.name,
      renterEmail: users.email,
      primaryImage: sql`(SELECT image_url FROM item_images WHERE item_id = ${items.id} ORDER BY is_primary DESC, id ASC LIMIT 1)`,
      hasReview: sql`(${reviews.id} IS NOT NULL)`,
    })
    .from(bookings)
    .innerJoin(items, eq(bookings.itemId, items.id))
    .innerJoin(users, eq(bookings.renterId, users.id))
    .leftJoin(reviews, eq(bookings.id, reviews.bookingId))
    .where(and(...conditions))
    .orderBy(desc(bookings.createdAt));

  return rows;
}

export async function getBookingById(bookingId, user) {
  const [row] = await db
    .select({
      id: bookings.id,
      itemId: bookings.itemId,
      renterId: bookings.renterId,
      startDate: bookings.startDate,
      endDate: bookings.endDate,
      totalDays: bookings.totalDays,
      subtotal: bookings.subtotal,
      serviceFee: bookings.serviceFee,
      totalPrice: bookings.totalPrice,
      status: bookings.status,
      note: bookings.note,
      createdAt: bookings.createdAt,
      itemTitle: items.title,
      ownerId: items.ownerId,
      hasReview: sql`(${reviews.id} IS NOT NULL)`,
    })
    .from(bookings)
    .innerJoin(items, eq(bookings.itemId, items.id))
    .leftJoin(reviews, eq(bookings.id, reviews.bookingId))
    .where(eq(bookings.id, bookingId))
    .limit(1);

  if (!row) throw new ApiError(404, 'NOT_FOUND', 'Booking not found');
  if (row.renterId !== user.id && row.ownerId !== user.id && user.role !== 'admin') {
    throw new ApiError(403, 'FORBIDDEN', 'You do not have access to this booking');
  }

  return row;
}

export async function transitionBookingStatus(bookingId, actor, targetStatus) {
  const today = getTodayUtcString();

  return db.transaction(async (tx) => {
    const [booking] = await tx
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);

    if (!booking) throw new ApiError(404, 'NOT_FOUND', 'Booking not found');

    // Lock the item row FOR UPDATE to prevent concurrent confirmation races
    const lockedResult = await tx.execute(
      sql`SELECT id, owner_id, title FROM items WHERE id = ${booking.itemId} FOR UPDATE`
    );
    const item = lockedResult.rows[0];
    if (!item) throw new ApiError(404, 'NOT_FOUND', 'Associated item not found');

    const isOwner = Number(item.owner_id) === actor.id;
    const isRenter = booking.renterId === actor.id;
    const isAdmin = actor.role === 'admin';

    if (!isOwner && !isRenter && !isAdmin) {
      throw new ApiError(403, 'FORBIDDEN', 'You are not a party to this booking');
    }

    if (!isValidTransition(booking.status, targetStatus)) {
      throw new ApiError(
        409,
        'INVALID_TRANSITION',
        `Cannot transition booking from "${booking.status}" to "${targetStatus}"`
      );
    }

    // Role & date rules per transition
    if (targetStatus === 'confirmed') {
      if (!isOwner && !isAdmin) {
        throw new ApiError(403, 'FORBIDDEN', 'Only the item owner can confirm a booking');
      }
      const available = await isRangeAvailable(tx, booking.itemId, booking.startDate, booking.endDate, {
        excludeBookingId: booking.id,
      });
      if (!available) {
        throw new ApiError(409, 'DATES_UNAVAILABLE', 'Item is no longer available for these dates');
      }
    } else if (targetStatus === 'rejected') {
      if (!isOwner && !isAdmin) {
        throw new ApiError(403, 'FORBIDDEN', 'Only the item owner can reject a booking');
      }
    } else if (targetStatus === 'cancelled') {
      if (booking.status === 'pending' && !isRenter && !isAdmin) {
        throw new ApiError(403, 'FORBIDDEN', 'Only the renter can cancel a pending booking');
      }
      if (booking.status === 'confirmed') {
        if (!isRenter && !isOwner && !isAdmin) {
          throw new ApiError(403, 'FORBIDDEN', 'Forbidden');
        }
        if (today >= booking.startDate) {
          throw new ApiError(409, 'TOO_LATE_TO_CANCEL', 'Confirmed bookings can only be cancelled before start date');
        }
      }
    } else if (targetStatus === 'ongoing') {
      if (!isOwner && !isAdmin) {
        throw new ApiError(403, 'FORBIDDEN', 'Only the item owner can mark a booking ongoing');
      }
    } else if (targetStatus === 'completed') {
      if (!isOwner && !isAdmin) {
        throw new ApiError(403, 'FORBIDDEN', 'Only the item owner can complete a booking');
      }
      if (today < booking.endDate) {
        throw new ApiError(409, 'TOO_EARLY_TO_COMPLETE', 'Booking can only be completed on or after end date');
      }
    }

    const [updated] = await tx
      .update(bookings)
      .set({ status: targetStatus, updatedAt: new Date() })
      .where(eq(bookings.id, booking.id))
      .returning();

    // Auto-reject competing pending bookings on confirmation
    if (targetStatus === 'confirmed') {
      const competing = await tx
        .update(bookings)
        .set({ status: 'rejected', updatedAt: new Date() })
        .where(
          and(
            eq(bookings.itemId, booking.itemId),
            eq(bookings.status, 'pending'),
            ne(bookings.id, booking.id),
            lte(bookings.startDate, booking.endDate),
            gte(bookings.endDate, booking.startDate)
          )
        )
        .returning({ renterId: bookings.renterId });

      for (const comp of competing) {
        await createNotification(tx, {
          userId: comp.renterId,
          type: 'BOOKING_REJECTED',
          message: `Your pending request for "${item.title}" was declined because those dates were confirmed for another renter.`,
          link: '/my-bookings',
        });
      }
    }

    // Notify counterparty
    const recipientId = isRenter ? Number(item.owner_id) : booking.renterId;
    await createNotification(tx, {
      userId: recipientId,
      type: `BOOKING_${targetStatus.toUpperCase()}`,
      message: `Booking #${booking.id} for "${item.title}" is now ${targetStatus}.`,
      link: '/my-bookings',
    });

    return updated;
  });
}
