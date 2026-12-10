import { Router } from 'express';
import { param } from 'express-validator';
import * as savedController from '../controllers/savedController.js';
import { verifyToken } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

router.get('/', verifyToken, savedController.getSavedItems);
router.post('/:itemId', verifyToken, [param('itemId').isInt({ min: 1 })], validate, savedController.toggleSavedItem);

export default router;
