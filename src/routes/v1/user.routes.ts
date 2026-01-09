import { Router } from 'express';
import { body } from 'express-validator';
import { UserController } from '../../controllers/user.controller';
import { AuthMiddleware } from '../../middleware/auth.middleware';
import { ValidatorMiddleware } from '../../middleware/validator.middleware';

const router = Router();

// ✅ All routes require authentication
router.use(AuthMiddleware.authenticate);

// ========================================
// PROFILE ROUTES (ALL USER TYPES)
// ========================================

router.get('/profile', UserController.getProfile);

router.put(
  '/profile',
  ValidatorMiddleware.validate([
    body('full_name').optional().isString().trim(),
    body('fullName').optional().isString().trim(),
    body('address').optional().isString().trim(),
    body('district').optional().isString().trim(),
    body('village').optional().isString().trim(),
    body('email').optional().isEmail(),
    body('dob').optional().isISO8601().withMessage('Invalid date format'),
    body('date_of_birth').optional().isISO8601().withMessage('Invalid date format'),
    body('gender').optional().isIn(['male', 'female', 'other']).withMessage('Invalid gender'),
    body('photo_url').optional().isString(), // ✅ Add photo_url validation
    body('photoUrl').optional().isString(), // ✅ Add photoUrl validation
  ]),
  UserController.updateProfile
);

router.put(
  '/profile/photo',
  ValidatorMiddleware.validate([
    body('photo_url').optional().isString(),
    body('photoUrl').optional().isString(),
  ]),
  UserController.updateProfilePhoto
);

router.post(
  '/profile/change-pin',
  ValidatorMiddleware.validate([
    body('current_pin').isString().notEmpty(),
    body('new_pin').isString().notEmpty(),
  ]),
  UserController.changePin
);

router.delete('/profile', UserController.deleteAccount);

// ========================================
// VERIFICATION ROUTES (LEADER ONLY) 🔒
// ========================================

router.get(
  '/verification/pending',
  AuthMiddleware.requireRole('leader'),
  UserController.getPendingMembers
);

router.get(
  '/verification/stats',
  AuthMiddleware.requireRole('leader'),
  UserController.getVerificationStats
);

router.get(
  '/verification/approved',
  AuthMiddleware.requireRole('leader'),
  UserController.getVerifiedMembers
);

router.get(
  '/verification/rejected',
  AuthMiddleware.requireRole('leader'),
  UserController.getRejectedMembers
);

router.post(
  '/verification/approve',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([
    body('member_id').optional().isString().notEmpty(),
    body('memberId').optional().isString().notEmpty(),
  ]),
  UserController.approveMember
);

router.post(
  '/verification/reject',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([
    body('member_id').optional().isString().notEmpty(),
    body('memberId').optional().isString().notEmpty(),
    body('reason').optional().isString().trim().isLength({ min: 10, max: 500 }),
    body('rejection_reason').optional().isString().trim().isLength({ min: 10, max: 500 }),
    body('rejectionReason').optional().isString().trim().isLength({ min: 10, max: 500 }),
  ]),
  UserController.rejectMember
);

export default router;