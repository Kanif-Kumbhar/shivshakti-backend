import { Router } from 'express';
import { body } from 'express-validator';
import { AuthController } from '../controllers/auth.controller';
import { AuthMiddleware } from '../middleware/auth.middleware';
import { ValidatorMiddleware } from '../middleware/validator.middleware';
import {
  authLimiter,
  otpLimiter,
  loginLimiter,
  registrationLimiter,
  emailLimiter,
} from '../middleware/rateLimiter.middleware';

const router = Router();

// TEMP DEBUG ROUTE
router.get('/debug-users', async (req, res) => {
  const { supabase } = require('../config/supabase.config');
  const { data, error } = await supabase.from('users').select('id, full_name, firebase_uid, registration_type, email').order('created_at', { ascending: false }).limit(3);
  res.json({ data, error });
});

// OTP Routes
router.post(
  '/send-otp',
  otpLimiter,
  ValidatorMiddleware.validate([
    body('phone').isString().trim().notEmpty().withMessage('Phone number is required'),
  ]),
  AuthController.sendOTP
);

router.post(
  '/verify-otp',
  authLimiter,
  ValidatorMiddleware.validate([
    body('phone').isString().trim(),
    body('idToken').isString().notEmpty(),
  ]),
  AuthController.verifyOTP
);

router.post(
  '/verify-firebase-token',
  authLimiter,
  ValidatorMiddleware.validate([
    body('phone').isString().trim(),
    body('id_token').isString().notEmpty(),
  ]),
  AuthController.verifyFirebaseTokenOnly
);

// Phone Check Routes
router.post(
  '/check-phone',
  authLimiter,
  ValidatorMiddleware.validate([
    body('phone')
      .isString()
      .trim()
      .notEmpty()
      .withMessage('Phone number is required')
      .isLength({ min: 10, max: 13 })
      .withMessage('Phone number must be between 10-13 characters'),
  ]),
  AuthController.checkUserPhone
);

router.post(
  '/check-leader-phone',
  authLimiter,
  ValidatorMiddleware.validate([body('phone').isString().trim().notEmpty()]),
  AuthController.checkLeaderPhone
);

router.post(
  '/check-sabhasadh',
  authLimiter,
  ValidatorMiddleware.validate([body('phone').isString().trim().notEmpty()]),
  AuthController.checkSabhasadhPhone
);

// Email Routes
router.post(
  '/send-email-login-link',
  emailLimiter,
  ValidatorMiddleware.validate([
    body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
  ]),
  AuthController.sendEmailLoginLink
);

router.post(
  '/login-email-password',
  loginLimiter,
  ValidatorMiddleware.validate([
    body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
    body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
  ]),
  AuthController.loginWithEmailPassword
);

// ✅ NEW: Email-only login (no PIN required)
router.post(
  '/login-email',
  loginLimiter,
  ValidatorMiddleware.validate([
    body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
    body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
  ]),
  AuthController.loginWithEmailOnly
);

// ✅ NEW: Check and setup user for first-time email login
router.post(
  '/check-and-setup-user',
  authLimiter,
  ValidatorMiddleware.validate([
    body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
    body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
  ]),
  AuthController.checkAndSetupUser
);

router.post(
  '/register-email-password',
  registrationLimiter,
  ValidatorMiddleware.validate([
    body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
    body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
    body('full_name').isString().trim().notEmpty().withMessage('Full name is required'),
    body('registration_type')
      .isIn(['leader', 'sabhasadh', 'secretary', 'treasurer', 'founderChairman'])
      .withMessage('Invalid registration type'),
  ]),
  AuthController.registerWithEmailPassword
);

// ✅ Chairman Registration Route
router.post(
  '/register-chairman',
  registrationLimiter,
  ValidatorMiddleware.validate([
    body('full_name').isString().trim().notEmpty().withMessage('Full name is required'),
    body('pin_hash').isString().notEmpty().withMessage('PIN hash is required'),
  ]),
  AuthController.registerChairman
);

// Registration Routes
router.post('/complete-registration', authLimiter, AuthController.completeRegistration);
router.post('/register-leader', registrationLimiter, AuthController.registerLeader);
router.post('/register-member', registrationLimiter, AuthController.registerMember);
router.post('/register-by-admin', authLimiter, AuthController.registerUserByAdmin);
router.post('/complete-first-time-setup', authLimiter, AuthController.completeFirstTimeSetup);

// Leader & Login Routes
router.post('/get-leaders', authLimiter, AuthController.getAvailableLeaders);
router.post('/login', loginLimiter, AuthController.loginWithPin);

// Agreement & Recovery Routes
router.post('/agreement', AuthMiddleware.authenticate, AuthController.saveAgreement);
router.post('/recovery-key/save', AuthMiddleware.authenticate, AuthController.saveRecoveryKey);
router.post('/recovery-key/recover', authLimiter, AuthController.recoverPasskey);
router.post('/verify-recovery-passkey', authLimiter, AuthController.verifyRecoveryPasskey);

// Session Routes
router.post('/verify-session', authLimiter, AuthController.verifySession);

export default router;