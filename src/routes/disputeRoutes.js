import { Router } from 'express';
import { body } from 'express-validator';
import * as disputeController from '../controllers/disputeController.js';
import { verifyToken } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

router.post(
  '/',
  verifyToken,
  [
    body('bookingId').isInt({ min: 1 }),
    body('reason').trim().isLength({ min: 10, max: 2000 }),
  ],
  validate,
  disputeController.createDispute
);

export default router;
