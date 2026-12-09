import { Router } from 'express';
import { param } from 'express-validator';
import * as notificationController from '../controllers/notificationController.js';
import { verifyToken } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

router.use(verifyToken);

router.get('/', notificationController.listNotifications);
router.get('/unread-count', notificationController.getUnreadCount);
router.patch('/read-all', notificationController.markAllAsRead);
router.patch('/:id/read', [param('id').isInt()], validate, notificationController.markAsRead);

export default router;
