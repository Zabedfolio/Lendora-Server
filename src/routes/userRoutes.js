import { Router } from 'express';
import { body, param } from 'express-validator';
import * as userController from '../controllers/userController.js';
import { verifyToken, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

router.get('/', verifyToken, requireRole('admin'), userController.listUsers);
router.get('/:id', [param('id').isInt()], validate, userController.getPublicProfile);
router.put(
  '/:id',
  verifyToken,
  [
    param('id').isInt(),
    body('name').optional().trim().isLength({ min: 2, max: 100 }),
    body('phone').optional({ nullable: true }).trim().isLength({ max: 30 }),
    body('avatarUrl').optional({ nullable: true }).trim().isString(),
  ],
  validate,
  userController.updateProfile
);

router.patch(
  '/:id/role',
  verifyToken,
  requireRole('admin'),
  [
    param('id').isInt(),
    body('role').isIn(['renter', 'lister', 'admin']).withMessage('Invalid role'),
  ],
  validate,
  userController.updateUserRole
);

router.patch(
  '/:id/status',
  verifyToken,
  requireRole('admin'),
  [param('id').isInt(), body('isActive').isBoolean()],
  validate,
  userController.updateUserStatus
);

router.delete(
  '/:id',
  verifyToken,
  requireRole('admin'),
  [param('id').isInt()],
  validate,
  userController.deleteUser
);

export default router;
