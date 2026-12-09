import { Router } from 'express';
import { body, param } from 'express-validator';
import * as bookingController from '../controllers/bookingController.js';
import { verifyToken } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

router.use(verifyToken);

router.post(
  '/',
  [
    body('itemId').isInt({ min: 1 }),
    body('startDate').isISO8601(),
    body('endDate').isISO8601(),
    body('note').optional({ nullable: true }).trim().isLength({ max: 1000 }),
  ],
  validate,
  bookingController.createBooking
);

router.get('/my', bookingController.getMyBookings);
router.get('/received', bookingController.getReceivedBookings);
router.get('/:id', [param('id').isInt()], validate, bookingController.getBookingById);

router.patch(
  '/:id/status',
  [
    param('id').isInt(),
    body('status').isIn(['confirmed', 'rejected', 'cancelled', 'ongoing', 'completed']),
  ],
  validate,
  bookingController.updateBookingStatus
);

export default router;
