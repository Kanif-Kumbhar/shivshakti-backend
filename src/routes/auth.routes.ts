// backend/src/routes/auth.routes.ts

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

// Verify OTP (existing - kept for backward compatibility)
router.post(
  '/verify-otp',
  authLimiter,
  ValidatorMiddleware.validate([
    body('phone').isString().trim(),
    body('idToken').isString().notEmpty(),
  ]),
  AuthController.verifyOTP
);

// Verify Firebase Token Only (DON'T save to DB)
router.post(
  '/verify-firebase-token',
  authLimiter,
  ValidatorMiddleware.validate([
    body('phone').isString().trim(),
    body('id_token').isString().notEmpty(),
  ]),
  AuthController.verifyFirebaseTokenOnly
);

// Check if user phone exists and is verified (NO AUTH REQUIRED)
router.post(
  '/check-phone',
  authLimiter,
  ValidatorMiddleware.validate([
    body('phone')
      .isString()
      .trim()
      .custom((value) => Validators.isValidPhone(value))
      .withMessage('Invalid phone number format'),
  ]),
  AuthController.checkUserPhone
);

// Check if Leader phone already exists
router.post(
  '/check-leader-phone',
  authLimiter,
  ValidatorMiddleware.validate([body('phone').isString().trim()]),
  AuthController.checkLeaderPhone
);

// Check if Sabhasadh exists in other app
router.post(
  '/check-sabhasadh',
  authLimiter,
  ValidatorMiddleware.validate([body('phone').isString().trim()]),
  AuthController.checkSabhasadhPhone
);

// Complete Registration (Save all data to DB on agreement)
router.post(
  '/complete-registration',
  authLimiter,
  ValidatorMiddleware.validate([
    body('phone').isString().trim(),
    body('firebase_uid').isString().notEmpty(),
    body('user_data').isObject(),
    body('pin_hash').isString().notEmpty(),
    body('encrypted_recovery_key').isString().notEmpty(),
    body('recovery_key_salt').isString().notEmpty(),
    body('agreement_accepted').isBoolean(),
  ]),
  AuthController.completeRegistration
);

// 🆕 NEW: Register Leader with Vibhag Creation
router.post(
  '/register-leader',
  authLimiter,
  ValidatorMiddleware.validate([
    body('firebase_uid').isString().notEmpty().withMessage('Firebase UID is required'),
    body('full_name').isString().trim().notEmpty().withMessage('Full name is required'),
    body('phone').isString().trim().notEmpty().withMessage('Phone is required'),
    body('district').isString().trim().notEmpty().withMessage('District is required'),
    body('village').isString().trim().notEmpty().withMessage('Village/Vibhag name is required'),
    body('dob').isString().notEmpty().withMessage('Date of birth is required'),
    body('gender').isIn(['male', 'female']).withMessage('Gender must be male or female'),
    body('address').optional().isString(),
    body('pin_hash').isString().notEmpty().withMessage('PIN hash is required'),
    body('encrypted_recovery_key').isString().notEmpty().withMessage('Recovery key is required'),
    body('recovery_key_salt').isString().notEmpty().withMessage('Recovery key salt is required'),
    body('agreement_accepted').isBoolean(),
  ]),
  AuthController.registerLeader
);

// 🆕 NEW: Register Member to existing Vibhag
router.post(
  '/register-member',
  authLimiter,
  ValidatorMiddleware.validate([
    body('firebase_uid').isString().notEmpty().withMessage('Firebase UID is required'),
    body('full_name').isString().trim().notEmpty().withMessage('Full name is required'),
    body('phone').isString().trim().notEmpty().withMessage('Phone is required'),
    body('district').isString().trim().notEmpty().withMessage('District is required'),
    body('village').isString().trim().notEmpty().withMessage('Village is required'),
    body('dob').isString().notEmpty().withMessage('Date of birth is required'),
    body('gender').isIn(['male', 'female']).withMessage('Gender must be male or female'),
    body('registration_type').isIn(['sabhasadh', 'secretary', 'treasurer']).withMessage('Invalid registration type'),
    body('vibhag_id').isString().notEmpty().withMessage('Vibhag ID is required'),
    body('leader_id').isString().notEmpty().withMessage('Leader ID is required'),
    body('address').optional().isString(),
    body('pin_hash').isString().notEmpty().withMessage('PIN hash is required'),
    body('encrypted_recovery_key').isString().notEmpty().withMessage('Recovery key is required'),
    body('recovery_key_salt').isString().notEmpty().withMessage('Recovery key salt is required'),
    body('agreement_accepted').isBoolean(),
  ]),
  AuthController.registerMember
);

// 🆕 NEW: Get available leaders in a location
router.post(
  '/get-leaders',
  authLimiter,
  ValidatorMiddleware.validate([
    body('district').isString().trim().notEmpty().withMessage('District is required'),
    body('village').isString().trim().notEmpty().withMessage('Village is required'),
  ]),
  AuthController.getAvailableLeaders
);

// Login with PIN (for auto-login fallback)
router.post(
  '/login',
  authLimiter,
  ValidatorMiddleware.validate([
    body('phone').isString().trim().notEmpty().withMessage('Phone is required'),
    body('pin_hash').isString().notEmpty().withMessage('PIN hash is required'),
  ]),
  AuthController.loginWithPin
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

// Verify recovery passkey with phone
router.post(
  '/verify-recovery-passkey',
  authLimiter,
  ValidatorMiddleware.validate([
    body('phone')
      .isString()
      .trim()
      .custom((value) => Validators.isValidPhone(value))
      .withMessage('Invalid phone number format'),
    body('recovery_passkey').isString().trim().isLength({ min: 24, max: 24 }).withMessage('Recovery passkey must be 24 characters'),
  ]),
  AuthController.verifyRecoveryPasskey
);

router.post(
  '/verify-session',
  authLimiter,
  ValidatorMiddleware.validate([
    body('user_id').isString().notEmpty(),
    body('refresh_token').isString().notEmpty(),
  ]),
  AuthController.verifySession
);

export default router;