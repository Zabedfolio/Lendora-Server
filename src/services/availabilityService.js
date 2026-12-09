import { and, eq, gte, inArray, lte, ne } from 'drizzle-orm';
import { db } from '../db/index.js';
import { bookings, availabilityBlocks } from '../db/schema.js';

/**
 * Pure helper for unit testing and in-memory overlap checks.
 * Two inclusive date ranges [s1, e1] and [s2, e2] overlap iff s1 <= e2 && e1 >= s2.
 */
export function rangesOverlap(startA, endA, startB, endB) {
  return startA <= endB && endA >= startB;
}

/**
 * Checks if a requested [startDate, endDate] inclusive range is available for an item.
 * Pending, rejected, cancelled, and completed bookings do NOT block dates.
 */
export async function isRangeAvailable(client, itemId, startDate, endDate, { excludeBookingId = null } = {}) {
  const executor = client || db;

  const bookingConditions = [
    eq(bookings.itemId, itemId),
    inArray(bookings.status, ['confirmed', 'ongoing']),
    lte(bookings.startDate, endDate),
    gte(bookings.endDate, startDate),
  ];

  if (excludeBookingId) {
    bookingConditions.push(ne(bookings.id, excludeBookingId));
  }

  const overlappingBookings = await executor
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(...bookingConditions))
    .limit(1);

  if (overlappingBookings.length > 0) return false;

  const overlappingBlocks = await executor
    .select({ id: availabilityBlocks.id })
    .from(availabilityBlocks)
    .where(
      and(
        eq(availabilityBlocks.itemId, itemId),
        lte(availabilityBlocks.startDate, endDate),
        gte(availabilityBlocks.endDate, startDate)
      )
    )
    .limit(1);

  return overlappingBlocks.length === 0;
}

export async function hasConfirmedBookingOverlap(client, itemId, startDate, endDate) {
  const executor = client || db;
  const overlapping = await executor
    .select({ id: bookings.id })
    .from(bookings)
    .where(
      and(
        eq(bookings.itemId, itemId),
        inArray(bookings.status, ['confirmed', 'ongoing']),
        lte(bookings.startDate, endDate),
        gte(bookings.endDate, startDate)
      )
    )
    .limit(1);

  return overlapping.length > 0;
}

export async function getItemAvailability(itemId) {
  const bookedRanges = await db
    .select({
      id: bookings.id,
      startDate: bookings.startDate,
      endDate: bookings.endDate,
      status: bookings.status,
    })
    .from(bookings)
    .where(and(eq(bookings.itemId, itemId), inArray(bookings.status, ['confirmed', 'ongoing'])));

  const blockedRanges = await db
    .select({
      id: availabilityBlocks.id,
      startDate: availabilityBlocks.startDate,
      endDate: availabilityBlocks.endDate,
      reason: availabilityBlocks.reason,
    })
    .from(availabilityBlocks)
    .where(eq(availabilityBlocks.itemId, itemId));

  return { bookedRanges, blockedRanges };
}
