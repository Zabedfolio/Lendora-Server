import { Router } from 'express';
import { body } from 'express-validator';
import * as reviewController from '../controllers/reviewController.js';
import { verifyToken } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

router.post(
  '/',
  verifyToken,
  [
    body('bookingId').isInt({ min: 1 }),
    body('rating').isInt({ min: 1, max: 5 }),
    body('comment').optional({ nullable: true }).trim().isLength({ max: 1000 }),
  ],
  validate,
  reviewController.createReview
);

export default router;
