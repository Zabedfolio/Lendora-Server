import { asyncHandler } from '../utils/asyncHandler.js';
import * as bookingService from '../services/bookingService.js';

export const createBooking = asyncHandler(async (req, res) => {
  const created = await bookingService.createBooking(req.user, req.body);
  res.status(201).json({ success: true, data: created });
});

export const getMyBookings = asyncHandler(async (req, res) => {
  const rows = await bookingService.listMyBookings(req.user.id, req.query.status);
  res.json({ success: true, data: rows });
});

export const getReceivedBookings = asyncHandler(async (req, res) => {
  const rows = await bookingService.listReceivedBookings(req.user.id, req.query.status);
  res.json({ success: true, data: rows });
});

export const getBookingById = asyncHandler(async (req, res) => {
  const booking = await bookingService.getBookingById(Number(req.params.id), req.user);
  res.json({ success: true, data: booking });
});

export const updateBookingStatus = asyncHandler(async (req, res) => {
  const updated = await bookingService.transitionBookingStatus(
    Number(req.params.id),
    req.user,
    req.body.status
  );
  res.json({ success: true, data: updated });
});
