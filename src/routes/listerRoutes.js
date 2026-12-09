import { Router } from 'express';
import * as listerController from '../controllers/listerController.js';
import { verifyToken, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/stats', verifyToken, requireRole('lister', 'admin'), listerController.getListerStats);

export default router;
