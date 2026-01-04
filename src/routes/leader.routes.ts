import { Router } from 'express';
import { body } from 'express-validator';
import { LeaderController } from '../controllers/leader.controller';
import { AuthMiddleware } from '../middleware/auth.middleware';
import { ValidatorMiddleware } from '../middleware/validator.middleware';

const router = Router();

// ========================================
// ALL ROUTES REQUIRE AUTHENTICATION
// ========================================
router.use(AuthMiddleware.authenticate);

// ========================================
// PROFILE MANAGEMENT ROUTES (All Users)
// ========================================

// Get profile (any authenticated user)
router.get('/profile', LeaderController.getProfile);

// Update profile (any authenticated user)
router.put(
  '/profile',
  ValidatorMiddleware.validate([
    body('full_name').optional().isString().trim(),
    body('fullName').optional().isString().trim(),
    body('address').optional().isString().trim(),
    body('district').optional().isString().trim(),
    body('village').optional().isString().trim(),
    body('email').optional().isEmail(),
  ]),
  LeaderController.updateProfile
);

// Update profile photo
router.put(
  '/profile/photo',
  ValidatorMiddleware.validate([
    body('photo_url').optional().isString(),
    body('photoUrl').optional().isString(),
  ]),
  LeaderController.updateProfilePhoto
);

// Change PIN
router.post(
  '/profile/change-pin',
  ValidatorMiddleware.validate([
    body('current_pin').isString().notEmpty(),
    body('new_pin').isString().notEmpty(),
  ]),
  LeaderController.changePin
);

// Delete account
router.delete('/profile', LeaderController.deleteAccount);

// ========================================
// VERIFICATION ROUTES (Leader Only)
// ========================================

// Get pending members for verification (Leader only)
router.get(
  '/verification/pending',
  LeaderController.getPendingMembers
);

// Get verification statistics (Leader only)
router.get(
  '/verification/stats',
  LeaderController.getVerificationStats
);

// Get all verified members (Leader only)
router.get(
  '/verification/approved',
  LeaderController.getVerifiedMembers
);

// Get all rejected members (Leader only)
router.get(
  '/verification/rejected',
  LeaderController.getRejectedMembers
);

// Approve a member (Leader only)
router.post(
  '/verification/approve',
  ValidatorMiddleware.validate([
    body('member_id')
      .optional()
      .isString()
      .notEmpty()
      .withMessage('Member ID is required'),
    body('memberId')
      .optional()
      .isString()
      .notEmpty()
      .withMessage('Member ID is required'),
  ]),
  LeaderController.approveMember
);

// Reject a member with reason (Leader only)
router.post(
  '/verification/reject',
  ValidatorMiddleware.validate([
    body('member_id')
      .optional()
      .isString()
      .notEmpty()
      .withMessage('Member ID is required'),
    body('memberId')
      .optional()
      .isString()
      .notEmpty()
      .withMessage('Member ID is required'),
    body('reason')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 10, max: 500 })
      .withMessage('Rejection reason must be between 10-500 characters'),
    body('rejection_reason')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 10, max: 500 })
      .withMessage('Rejection reason must be between 10-500 characters'),
    body('rejectionReason')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 10, max: 500 })
      .withMessage('Rejection reason must be between 10-500 characters'),
  ]),
  LeaderController.rejectMember
);

export default router;