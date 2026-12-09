import { Router } from 'express';
import { body, param } from 'express-validator';
import * as categoryController from '../controllers/categoryController.js';
import { verifyToken, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

router.get('/', categoryController.listCategories);

router.post(
  '/',
  verifyToken,
  requireRole('admin'),
  [body('name').trim().isLength({ min: 2, max: 80 }), body('icon').optional().trim().isLength({ max: 50 })],
  validate,
  categoryController.createCategory
);

router.put(
  '/:id',
  verifyToken,
  requireRole('admin'),
  [param('id').isInt(), body('name').optional().trim().isLength({ min: 2, max: 80 })],
  validate,
  categoryController.updateCategory
);

router.delete(
  '/:id',
  verifyToken,
  requireRole('admin'),
  [param('id').isInt()],
  validate,
  categoryController.deleteCategory
);

export default router;
