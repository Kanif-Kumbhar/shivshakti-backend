import { Router } from 'express';
import { query, body, param } from 'express-validator';
import { AuthMiddleware } from '../../middleware/auth.middleware';
import { ValidatorMiddleware } from '../../middleware/validator.middleware';
import { AttendanceController } from '../../controllers/attendance.controller';

const router = Router();

router.use(AuthMiddleware.authenticate);

// ========================================
// MEMBER ROUTES
// ========================================

router.get(
  '/summary',
  ValidatorMiddleware.validate([
    query('user_id').optional().isUUID(),
    query('userId').optional().isUUID(),
    query('year').isInt({ min: 2020, max: 2100 }),
    query('month').isInt({ min: 1, max: 12 }),
  ]),
  AttendanceController.getMonthlySummary
);

router.get('/today', AttendanceController.getTodayAttendance);

router.post(
  '/clock-in',
  ValidatorMiddleware.validate([
    body('latitude').isFloat({ min: -90, max: 90 }),
    body('longitude').isFloat({ min: -180, max: 180 }),
    body('accuracy').optional().isFloat(),
    body('device_id').optional().isString(),
    body('deviceId').optional().isString(),
  ]),
  AttendanceController.clockIn
);

router.post(
  '/clock-out',
  ValidatorMiddleware.validate([
    body('latitude').isFloat({ min: -90, max: 90 }),
    body('longitude').isFloat({ min: -180, max: 180 }),
    body('accuracy').optional().isFloat(),
    body('device_id').optional().isString(),
    body('deviceId').optional().isString(),
  ]),
  AttendanceController.clockOut
);

router.get(
  '/history',
  ValidatorMiddleware.validate([
    query('user_id').optional().isUUID(),
    query('userId').optional().isUUID(),
    query('start_date').optional().isISO8601(),
    query('startDate').optional().isISO8601(),
    query('end_date').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  AttendanceController.getAttendanceHistory
);

// ========================================
// LEADER ROUTES
// ========================================

router.get(
  '/team',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([
    query('date').optional().isISO8601(),
    query('vibhag_id').optional().isUUID(),
    query('vibhagId').optional().isUUID(),
  ]),
  AttendanceController.getTeamAttendance
);

router.get(
  '/team/:user_id',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([
    param('user_id').isUUID(),
    query('start_date').optional().isISO8601(),
    query('end_date').optional().isISO8601(),
  ]),
  AttendanceController.getMemberAttendanceDetails
);

router.post(
  '/manual-entry',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([
    body('user_id').optional().isUUID(),
    body('userId').optional().isUUID(),
    body('date').isISO8601(),
    body('punch_in_time').optional().isISO8601(),
    body('punchInTime').optional().isISO8601(),
    body('punch_out_time').optional().isISO8601(),
    body('punchOutTime').optional().isISO8601(),
    body('reason').isString().isLength({ min: 10, max: 500 }),
  ]),
  AttendanceController.createManualEntry
);

router.get(
  '/stats',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([
    query('vibhag_id').optional().isUUID(),
    query('vibhagId').optional().isUUID(),
    query('year').optional().isInt({ min: 2020, max: 2100 }),
    query('month').optional().isInt({ min: 1, max: 12 }),
  ]),
  AttendanceController.getAttendanceStats
);

export default router;