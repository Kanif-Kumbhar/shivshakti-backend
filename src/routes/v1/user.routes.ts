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
    body('photo_url').optional().isString(),
    body('photoUrl').optional().isString(),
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

// ✅ NEW: Update documents route
router.patch(
  '/documents',
  ValidatorMiddleware.validate([
    body('photo_url').optional().isString().trim(),
    body('photoUrl').optional().isString().trim(),
    body('aadhaar_url').optional().isString().trim(),
    body('aadhaarUrl').optional().isString().trim(),
    body('pan_url').optional().isString().trim(),
    body('panUrl').optional().isString().trim(),
    body('agreement_accepted').optional().isBoolean(),
    body('agreementAccepted').optional().isBoolean(),
  ]),
  UserController.updateDocuments
);

router.post(
  '/profile/change-pin',
  ValidatorMiddleware.validate([
    body('current_pin').isString().notEmpty(),
    body('new_pin').isString().notEmpty(),
  ]),
  UserController.changePin
);

// ✅ NEW: Resubmit verification after rejection — resets status to 'pending'
router.patch(
  '/resubmit-verification',
  ValidatorMiddleware.validate([
    body('full_name').optional().isString().trim(),
    body('phone').optional().isString().trim(),
    body('address').optional().isString().trim(),
    body('dob').optional().isISO8601().withMessage('Invalid date format'),
    body('gender').optional().isIn(['male', 'female', 'other']),
    body('aadhaar_url').optional().isString().trim(),
    body('pan_url').optional().isString().trim(),
    body('photo_url').optional().isString().trim(),
  ]),
  UserController.resubmitVerification   // ← add this method (see below)
);

router.delete('/profile', UserController.deleteAccount);

// ========================================
// GROUP/VIBHAG ROUTES (NEW) 🆕
// ========================================

// Get user's organization directory
router.get('/directory', UserController.getDirectory);

// Get user's group information
router.get('/my-group', UserController.getMyGroup);

// Get members in user's vibhag (sabhasadh can see their peers)
router.get('/vibhag-members', UserController.getVibhagMembers);

// Get specific user profile (for viewing other members)
router.get('/member/:userId', UserController.getMemberProfile);

// Get quick stats for Sabhasadh dashboard
router.get('/sabhasadh-stats', AuthMiddleware.requireRole('sabhasadh'), UserController.getSabhasadhStats);
router.get(
  '/leader/partners',
  AuthMiddleware.requireRole('leader', 'groupLeaderAssistant', 'miniClusterHead'),
  UserController.getLeaderPartners
);
router.get(
  '/leader/partners/:partnerId/jobs',
  AuthMiddleware.requireRole('leader', 'groupLeaderAssistant', 'miniClusterHead'),
  UserController.getLeaderPartnerJobs
);
router.get(
  '/leader/partners/:partnerId/jobs/:jobId',
  AuthMiddleware.requireRole('leader', 'groupLeaderAssistant', 'miniClusterHead'),
  UserController.getLeaderPartnerJobDetail
);

// ========================================
// VERIFICATION ROUTES (LEADER ONLY) 🔒
// ========================================

router.get(
  '/verification/pending',
  AuthMiddleware.requireRole('leader', 'groupLeaderAssistant', 'miniClusterHead', 'clusterAdministrativeOfficer'),
  UserController.getPendingMembers
);

router.get(
  '/verification/stats',
  AuthMiddleware.requireRole('leader', 'groupLeaderAssistant', 'miniClusterHead', 'clusterAdministrativeOfficer'),
  UserController.getVerificationStats
);

router.get(
  '/verification/approved',
  AuthMiddleware.requireRole('leader', 'groupLeaderAssistant', 'miniClusterHead', 'clusterAdministrativeOfficer'),
  UserController.getVerifiedMembers
);

router.get(
  '/verification/rejected',
  AuthMiddleware.requireRole('leader', 'groupLeaderAssistant', 'miniClusterHead', 'clusterAdministrativeOfficer'),
  UserController.getRejectedMembers
);

router.post(
  '/verification/approve',
  AuthMiddleware.requireRole('leader', 'miniClusterHead', 'clusterAdministrativeOfficer'),
  ValidatorMiddleware.validate([
    body('member_id').optional().isString().notEmpty(),
    body('memberId').optional().isString().notEmpty(),
  ]),
  UserController.approveMember
);

router.post(
  '/verification/reject',
  AuthMiddleware.requireRole('leader', 'miniClusterHead', 'clusterAdministrativeOfficer'),
  ValidatorMiddleware.validate([
    body('member_id').optional().isString().notEmpty(),
    body('memberId').optional().isString().notEmpty(),
    body('reason').optional().isString().trim().isLength({ min: 10, max: 500 }),
    body('rejection_reason').optional().isString().trim().isLength({ min: 10, max: 500 }),
    body('rejectionReason').optional().isString().trim().isLength({ min: 10, max: 500 }),
  ]),
  UserController.rejectMember
);

router.put(
  '/verification/status/:id',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([
    body('status').isString().isIn(['ACTIVE', 'SUSPENDED', 'BANNED']),
    body('reason').optional().isString().trim(),
  ]),
  UserController.updateMemberStatus
);

// ========================================
// CHAIRMAN VERIFICATION ROUTES 👑
// ========================================

router.get(
  '/verification/pending-leaders',
  AuthMiddleware.requireRole('founderChairman'),
  UserController.getPendingLeaders
);

router.post(
  '/verification/verify-leader',
  AuthMiddleware.requireRole('founderChairman'),
  ValidatorMiddleware.validate([
    body('leader_id').optional().isString().notEmpty(),
    body('leaderId').optional().isString().notEmpty(),
    body('status').isString().isIn(['approved', 'rejected']),
    body('reason').optional().isString().trim(),
  ]),
  UserController.verifyLeader
);

export default router;
