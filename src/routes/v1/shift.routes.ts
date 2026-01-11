import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { AuthMiddleware } from '../../middleware/auth.middleware';
import { ValidatorMiddleware } from '../../middleware/validator.middleware';
import { ShiftController } from '../../controllers/shift.controller';

const router = Router();

router.use(AuthMiddleware.authenticate);

// ========================================
// SHIFT TEMPLATE ROUTES (LEADER ONLY)
// ========================================

router.get(
  '/templates',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([
    query('vibhag_id').optional().isUUID(),
    query('vibhagId').optional().isUUID(),
  ]),
  ShiftController.getShiftTemplates
);

router.post(
  '/templates',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([
    body('vibhag_id').optional().isUUID(),
    body('vibhagId').optional().isUUID(),
    body('shift_name').optional().isString().trim().notEmpty(),
    body('shiftName').optional().isString().trim().notEmpty(),
    body('shift_code').optional().isString().trim().notEmpty(),
    body('shiftCode').optional().isString().trim().notEmpty(),
    body('start_time')
      .optional()
      .matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/),
    body('startTime')
      .optional()
      .matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/),
    body('end_time')
      .optional()
      .matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/),
    body('endTime')
      .optional()
      .matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/),
    body('grace_period_minutes').optional().isInt({ min: 0, max: 60 }),
    body('gracePeriodMinutes').optional().isInt({ min: 0, max: 60 }),
  ]),
  ShiftController.createShiftTemplate
);

// ========================================
// SHIFT ASSIGNMENT ROUTES
// ========================================

router.post(
  '/assign',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([
    body('user_id').optional().isUUID(),
    body('userId').optional().isUUID(),
    body('shift_template_id').optional().isUUID(),
    body('shiftTemplateId').optional().isUUID(),
    body('work_location_id').optional().isUUID(),
    body('workLocationId').optional().isUUID(),
    body('effective_from').optional().isISO8601(),
    body('effectiveFrom').optional().isISO8601(),
    body('effective_until').optional().isISO8601(),
    body('effectiveUntil').optional().isISO8601(),
  ]),
  ShiftController.assignShift
);

router.get('/my-shift', ShiftController.getMyShift);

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