import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { AuthController } from '../controllers/auth.controller';
import { AuthMiddleware } from '../middleware/auth.middleware';
import { ValidatorMiddleware } from '../middleware/validator.middleware';
import {
  authLimiter,
  loginLimiter,
  registrationLimiter,
  strictLimiter,
} from '../middleware/rateLimiter.middleware';

const router = Router();

// ─────────────────────────────────────────────────────────────
// PUBLIC ROUTES — Auth
// ─────────────────────────────────────────────────────────────

/**
 * POST /auth/login
 * Supabase email+password login — never calls listUsers().
 */
router.post(
  '/login',
  loginLimiter,
  ValidatorMiddleware.validate([
    body('email').isEmail().normalizeEmail({ gmail_remove_dots: false }).withMessage('Valid email address is required'),
    body('password')
      .isString()
      .isLength({ min: 6 })
      .withMessage('Password must be at least 6 characters'),
  ]),
  AuthController.login
);

/**
 * POST /auth/register-self
 * Self-registration for: leader, groupLeaderAssistant, sabhasadh.
 * Chairman also uses this route but requires chairman_activation_code.
 */
router.post(
  '/register-self',
  registrationLimiter,
  ValidatorMiddleware.validate([
    body('email').isEmail().normalizeEmail({ gmail_remove_dots: false }).withMessage('Valid email address is required'),
    body('password')
      .isString()
      .isLength({ min: 8 })
      .withMessage('Password must be at least 8 characters'),
    body('full_name')
      .isString()
      .trim()
      .isLength({ min: 2, max: 255 })
      .withMessage('Full name must be 2–255 characters'),
    body('registration_type')
      .isIn(['leader', 'groupLeaderAssistant', 'sabhasadh', 'founderChairman'])
      .withMessage(
        'Invalid registration type. Allowed: leader, groupLeaderAssistant, sabhasadh, founderChairman'
      ),
    body('pin_hash').isString().notEmpty().withMessage('PIN hash is required'),
    body('agreement_accepted')
      .isBoolean()
      .equals('true')
      .withMessage('You must accept the agreement'),
  ]),
  AuthController.registerSelf
);

/**
 * POST /auth/activate-account
 * First-time setup for invited users (L1–L6).
 * Requires a valid invitation_token.
 */
router.post(
  '/activate-account',
  registrationLimiter,
  ValidatorMiddleware.validate([
    body('invitation_token')
      .isString()
      .trim()
      .notEmpty()
      .withMessage('invitation_token is required'),
    body('email').isEmail().normalizeEmail({ gmail_remove_dots: false }).withMessage('Valid email address is required'),
    body('password')
      .isString()
      .isLength({ min: 8 })
      .withMessage('Password must be at least 8 characters'),
    body('full_name')
      .isString()
      .trim()
      .isLength({ min: 2, max: 255 })
      .withMessage('Full name is required (2–255 characters)'),
    body('pin_hash').optional().isString().withMessage('Invalid value'),  // ✅ was: .notEmpty().withMessage('PIN hash is required')
    body('agreement_accepted')
      .isBoolean()
      .equals('true')
      .withMessage('You must accept the agreement'),
  ]),
  AuthController.activateAccount
);

/**
 * POST /auth/refresh-token
 * Get a new access token using a valid refresh token.
 */
router.post(
  '/refresh-token',
  authLimiter,
  ValidatorMiddleware.validate([
    body('refresh_token').isString().notEmpty().withMessage('refresh_token is required'),
  ]),
  AuthController.refreshToken
);

/**
 * POST /auth/logout
 * Revoke the refresh token.
 */
router.post('/logout', AuthMiddleware.authenticate, AuthController.logout);

/**
 * POST /auth/verify-session
 * Verify an access token and get current user info.
 */
router.post('/verify-session', authLimiter, AuthController.verifySession);

/**
 * POST /auth/check-email
 * Check if an email is already registered (for frontend UX).
 */
router.post(
  '/check-email',
  authLimiter,
  ValidatorMiddleware.validate([
    body('email').isEmail().normalizeEmail({ gmail_remove_dots: false }).withMessage('Valid email is required'),
  ]),
  AuthController.checkEmail
);

/**
 * GET /auth/invitation-info?token=TOKEN
 * Public — used by the "Activate Account" sheet to pre-fill user details.
 * ✅ Fixed: added leading slash to path
 */
router.get(
  '/invitation-info',
  authLimiter,
  ValidatorMiddleware.validate([
    query('token')
      .isString()
      .trim()
      .notEmpty()
      .withMessage('token query parameter is required'),
  ]),
  AuthController.getInvitationInfo
);

/**
 * GET /auth/lookup-vibhag
 * Public — look up vibhag details.
 * ✅ Fixed: removed double /auth/ prefix
 */
router.get('/lookup-vibhag', AuthController.lookupVibhag);

/**
 * GET /auth/lookup-mini-cluster-heads
 * Public — look up mini cluster heads.
 * ✅ Fixed: removed double /auth/ prefix
 */
router.get('/lookup-mini-cluster-heads', AuthController.lookupMiniClusterHeads);

// ─────────────────────────────────────────────────────────────
// PROTECTED ROUTES — Invitation Management
// ─────────────────────────────────────────────────────────────

/**
 * POST /auth/invite-user
 * Create an invitation for a user below your hierarchy level.
 * JWT-protected. Frontend delivers the invitation token to the invitee.
 */
router.post(
  '/invite-user',
  AuthMiddleware.authenticate,
  AuthMiddleware.canCreateUser(),
  strictLimiter,
  ValidatorMiddleware.validate([
    body('registration_type')
      .isString()
      .notEmpty()
      .withMessage('registration_type is required'),
    body('target_email')
      .optional()
      .isEmail()
      .normalizeEmail({ gmail_remove_dots: false })
      .withMessage('Valid email is required for target_email'),
    body('target_phone')
      .optional()
      .isString()
      .withMessage('target_phone must be a string'),
  ]),
  AuthController.inviteUser
);

/**
 * GET /auth/invitations
 * List all pending invitations created by the current user.
 */
router.get('/invitations', AuthMiddleware.authenticate, AuthController.getMyInvitations);

/**
 * DELETE /auth/invitations/:id
 * Revoke a pending invitation.
 */
router.delete(
  '/invitations/:id',
  AuthMiddleware.authenticate,
  ValidatorMiddleware.validate([
    param('id').isUUID().withMessage('Valid invitation ID is required'),
  ]),
  AuthController.revokeInvitation
);

// ─────────────────────────────────────────────────────────────
// DEBUG — remove before production
// ─────────────────────────────────────────────────────────────
if (process.env.NODE_ENV === 'development') {
  router.get('/debug-users', async (req, res) => {
    const { supabase } = require('../config/supabase.config');
    const { data, error } = await supabase
      .from('users')
      .select('id, full_name, auth_uid, registration_type, email')
      .order('created_at', { ascending: false })
      .limit(5);
    res.json({ data, error });
  });
}

export default router;