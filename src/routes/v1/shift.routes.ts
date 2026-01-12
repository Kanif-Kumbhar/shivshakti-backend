import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { AuthMiddleware } from '../../middleware/auth.middleware';
import { ValidatorMiddleware } from '../../middleware/validator.middleware';
import { ShiftController } from '../../controllers/shift.controller';

const router = Router();

router.use(AuthMiddleware.authenticate);

// ========================================
// WORK ASSIGNMENT ROUTES (FIXED OFFICE HOURS)
// ========================================

// Assign work location to user
router.post(
  '/work-assignments',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([
    body('user_id').optional().isUUID(),
    body('userId').optional().isUUID(),
    body('work_location_id').optional().isUUID(),
    body('workLocationId').optional().isUUID(),
    body('effective_from').optional().isISO8601(),
    body('effectiveFrom').optional().isISO8601(),
    body('effective_until').optional().isISO8601(),
    body('effectiveUntil').optional().isISO8601(),
    body('notes').optional().isString().trim(),
  ]),
  ShiftController.assignWorkLocation
);

// Get specific user's work assignment
router.get(
  '/work-assignments/user/:userId',
  ValidatorMiddleware.validate([param('userId').isUUID()]),
  ShiftController.getUserWorkAssignment
);

// Get all work assignments for a vibhag
router.get(
  '/work-assignments/vibhag/:vibhagId',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([param('vibhagId').isUUID()]),
  ShiftController.getVibhagWorkAssignments
);

// Update work assignment
router.put(
  '/work-assignments/:assignmentId',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([
    param('assignmentId').isUUID(),
    body('work_location_id').optional().isUUID(),
    body('workLocationId').optional().isUUID(),
    body('effective_from').optional().isISO8601(),
    body('effectiveFrom').optional().isISO8601(),
    body('effective_until').optional().isISO8601(),
    body('effectiveUntil').optional().isISO8601(),
    body('notes').optional().isString().trim(),
  ]),
  ShiftController.updateWorkAssignment
);

// Delete work assignment
router.delete(
  '/work-assignments/:assignmentId',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([param('assignmentId').isUUID()]),
  ShiftController.deleteWorkAssignment
);

// ========================================
// MEMBER SHIFT ROUTES
// ========================================

// Get my current shift (for members)
router.get('/my-shift', ShiftController.getMyShift);

// Get team shifts (for leaders)
router.get(
  '/team-shifts',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([
    query('vibhag_id').optional().isUUID(),
    query('vibhagId').optional().isUUID(),
  ]),
  ShiftController.getTeamShifts
);

export default router;