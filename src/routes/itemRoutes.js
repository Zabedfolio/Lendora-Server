import { Router } from 'express';
import { body, param, query } from 'express-validator';
import * as itemController from '../controllers/itemController.js';
import { verifyToken } from '../middleware/auth.js';
import { uploadItemImages } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';

const router = Router();

router.get('/', itemController.listItems);
router.get(
  '/price-suggestion',
  [query('categoryId').isInt({ min: 1 }), query('location').optional().isString()],
  validate,
  itemController.getPriceSuggestion
);
router.get('/my', verifyToken, itemController.getMyItems);
router.get('/:id', [param('id').isInt()], validate, itemController.getItemById);
router.get('/:id/similar', [param('id').isInt()], validate, itemController.getSimilarItems);
router.get('/:id/availability', [param('id').isInt()], validate, itemController.getAvailability);
router.get('/:id/reviews', [param('id').isInt()], validate, itemController.getItemReviews);

router.post(
  '/',
  verifyToken,
  [
    body('title').trim().isLength({ min: 3, max: 150 }),
    body('description').trim().isLength({ min: 10, max: 5000 }),
    body('categoryId').isInt({ min: 1 }),
    body('pricePerDay').isFloat({ gt: 0 }),
    body('location').trim().isLength({ min: 2, max: 150 }),
  ],
  validate,
  itemController.createItem
);

router.put(
  '/:id',
  verifyToken,
  [
    param('id').isInt(),
    body('title').optional().trim().isLength({ min: 3, max: 150 }),
    body('description').optional().trim().isLength({ min: 10, max: 5000 }),
    body('categoryId').optional().isInt({ min: 1 }),
    body('pricePerDay').optional().isFloat({ gt: 0 }),
    body('location').optional().trim().isLength({ min: 2, max: 150 }),
    body('status').optional().isIn(['active', 'inactive']),
  ],
  validate,
  itemController.updateItem
);

router.delete('/:id', verifyToken, [param('id').isInt()], validate, itemController.deleteItem);

router.post(
  '/:id/images',
  verifyToken,
  [param('id').isInt()],
  validate,
  uploadItemImages,
  itemController.uploadImages
);

router.delete(
  '/:id/images/:imageId',
  verifyToken,
  [param('id').isInt(), param('imageId').isInt()],
  validate,
  itemController.deleteImage
);

router.patch(
  '/:id/images/:imageId/primary',
  verifyToken,
  [param('id').isInt(), param('imageId').isInt()],
  validate,
  itemController.setPrimaryImage
);

router.post(
  '/:id/blocks',
  verifyToken,
  [
    param('id').isInt(),
    body('startDate').isISO8601(),
    body('endDate').isISO8601(),
    body('reason').optional().trim().isLength({ max: 200 }),
  ],
  validate,
  itemController.addBlock
);

router.delete(
  '/:id/blocks/:blockId',
  verifyToken,
  [param('id').isInt(), param('blockId').isInt()],
  validate,
  itemController.deleteBlock
);

export default router;
