import { Router } from 'express';
import { body } from 'express-validator';
import * as authController from '../controllers/authController.js';
import { verifyToken } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';

const router = Router();

const passwordRules = body('password')
  .isLength({ min: 8 })
  .withMessage('Password must be at least 8 characters')
  .matches(/^(?=.*[A-Za-z])(?=.*\d).+$/)
  .withMessage('Password must contain at least one letter and one number');

router.post(
  '/register',
  authRateLimiter,
  [
    body('name').trim().isLength({ min: 2, max: 100 }).withMessage('Name must be 2-100 characters'),
    body('email').isEmail().withMessage('Valid email is required'),
    passwordRules,
  ],
  validate,
  authController.register
);

router.post(
  '/login',
  authRateLimiter,
  [
    body('email').isEmail().withMessage('Valid email is required'),
    body('password').notEmpty().withMessage('Password is required'),
  ],
  validate,
  authController.login
);

router.post('/refresh-token', authController.refreshToken);
router.post(
  '/better-auth-exchange',
  [body('token').notEmpty().withMessage('Better Auth JWT is required')],
  validate,
  authController.betterAuthExchange
);
router.post('/logout', verifyToken, authController.logout);
router.get('/me', verifyToken, authController.getMe);

router.post(
  '/forgot-password',
  authRateLimiter,
  [body('email').isEmail().withMessage('Valid email is required')],
  validate,
  authController.forgotPassword
);

router.post(
  '/reset-password',
  [body('token').notEmpty().withMessage('Reset token is required'), passwordRules],
  validate,
  authController.resetPassword
);

router.patch(
  '/change-password',
  verifyToken,
  [
    body('currentPassword').notEmpty().withMessage('Current password is required'),
    body('newPassword')
      .isLength({ min: 8 })
      .withMessage('New password must be at least 8 characters')
      .matches(/^(?=.*[A-Za-z])(?=.*\d).+$/)
      .withMessage('New password must contain at least one letter and one number'),
  ],
  validate,
  authController.changePassword
);

export default router;
