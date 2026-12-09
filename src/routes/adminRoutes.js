import { Router } from 'express';
import { body, param } from 'express-validator';
import * as adminController from '../controllers/adminController.js';
import { verifyToken, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

router.use(verifyToken, requireRole('admin'));

router.get('/stats', adminController.getAdminStats);
router.get('/disputes', adminController.listAdminDisputes);
router.patch(
  '/disputes/:id',
  [
    param('id').isInt(),
    body('status').isIn(['resolved', 'dismissed']),
    body('resolution').trim().isLength({ min: 3, max: 2000 }),
  ],
  validate,
  adminController.resolveDispute
);
router.get('/listings', adminController.listAdminListings);
router.patch(
  '/listings/:id/moderate',
  [param('id').isInt(), body('action').isIn(['approve', 'flag', 'remove'])],
  validate,
  adminController.moderateListing
);

export default router;
