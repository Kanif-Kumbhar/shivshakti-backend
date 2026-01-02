import { Router } from 'express';
import { body } from 'express-validator';
import { AuthController } from '../controllers/auth.controller';
import { AuthMiddleware } from '../middleware/auth.middleware';
import { ValidatorMiddleware } from '../middleware/validator.middleware';
import { authLimiter } from '../middleware/rateLimiter.middleware';
import { Validators } from '../utils/validators.util';

const router = Router();

// Send OTP
router.post(
  '/send-otp',
  authLimiter,
  ValidatorMiddleware.validate([
    body('phone')
      .isString()
      .trim()
      .custom((value) => Validators.isValidPhone(value))
      .withMessage('Invalid phone number format'),
  ]),
  AuthController.sendOTP
);

// Verify OTP
router.post(
  '/verify-otp',
  authLimiter,
  ValidatorMiddleware.validate([
    body('phone').isString().trim(),
    body('idToken').isString().notEmpty(),
  ]),
  AuthController.verifyOTP
);

// Save agreement (protected)
router.post('/agreement', AuthMiddleware.authenticate, AuthController.saveAgreement);

// Save recovery key (protected)
router.post(
  '/recovery-key/save',
  AuthMiddleware.authenticate,
  ValidatorMiddleware.validate([body('recoveryKey').isString().isLength({ min: 12 })]),
  AuthController.saveRecoveryKey
);

// Recover passkey (requires OTP verification)
router.post(
  '/recovery-key/recover',
  authLimiter,
  ValidatorMiddleware.validate([
    body('phone').isString().trim(),
    body('idToken').isString().notEmpty(),
  ]),
  AuthController.recoverPasskey
);

export default router;
