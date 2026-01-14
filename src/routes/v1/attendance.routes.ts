import { Router } from 'express';
import { query, body, param } from 'express-validator';
import { AuthMiddleware } from '../../middleware/auth.middleware';
import { ValidatorMiddleware } from '../../middleware/validator.middleware';
import { AttendanceController } from '../../controllers/attendance.controller';
import { AttendanceExportController } from '../../controllers/export.controller';

const router = Router();

// Apply authentication to all routes
router.use(AuthMiddleware.authenticate);

// ========================================
// MEMBER ROUTES
// ========================================

/**
 * Get monthly summary
 * GET /api/v1/attendance/summary?user_id=xxx&year=2026&month=1
 */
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

/**
 * Get today's attendance
 * GET /api/v1/attendance/today?user_id=xxx&date=YYYY-MM-DD
 */
router.get(
  '/today',
  ValidatorMiddleware.validate([
    query('user_id').optional().isUUID(),
    query('userId').optional().isUUID(),
    query('date').optional().isISO8601(),
  ]),
  AttendanceController.getTodayAttendance
);

/**
 * Get yearly summary (all 12 months aggregated)
 * GET /api/v1/attendance/yearly-summary?user_id=xxx&year=2026
 */
router.get(
  '/yearly-summary',
  ValidatorMiddleware.validate([
    query('user_id').optional().isUUID(),
    query('userId').optional().isUUID(),
    query('year').optional().isInt({ min: 2020, max: 2100 }),
  ]),
  AttendanceController.getYearlySummary
);

/**
 * Clock In
 * POST /api/v1/attendance/clock-in
 */
router.post(
  '/clock-in',
  ValidatorMiddleware.validate([
    body('latitude').isFloat({ min: -90, max: 90 }).withMessage('Valid latitude required'),
    body('longitude').isFloat({ min: -180, max: 180 }).withMessage('Valid longitude required'),
    body('accuracy').optional().isFloat(),
    body('device_id').optional().isString(),
    body('deviceId').optional().isString(),
  ]),
  AttendanceController.clockIn
);

/**
 * Clock Out
 * POST /api/v1/attendance/clock-out
 */
router.post(
  '/clock-out',
  ValidatorMiddleware.validate([
    body('latitude').isFloat({ min: -90, max: 90 }).withMessage('Valid latitude required'),
    body('longitude').isFloat({ min: -180, max: 180 }).withMessage('Valid longitude required'),
    body('accuracy').optional().isFloat(),
    body('device_id').optional().isString(),
    body('deviceId').optional().isString(),
    body('early_departure_reason')
      .optional()
      .isString()
      .isLength({ min: 10, max: 500 })
      .withMessage('Reason must be 10-500 characters'),
  ]),
  AttendanceController.clockOut
);

/**
 * Get attendance history
 * GET /api/v1/attendance/history?user_id=xxx&start_date=xxx&end_date=xxx&limit=30
 */
router.get(
  '/history',
  ValidatorMiddleware.validate([
    query('user_id').optional().isUUID(),
    query('userId').optional().isUUID(),
    query('start_date').optional().isISO8601(),
    query('startDate').optional().isISO8601(),
    query('end_date').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
    query('year').optional().isInt({ min: 2020, max: 2100 }),
    query('month').optional().isInt({ min: 1, max: 12 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  AttendanceController.getAttendanceHistory
);

// ========================================
// LEADER ROUTES
// ========================================

/**
 * Get team attendance
 * GET /api/v1/attendance/team?date=YYYY-MM-DD&vibhag_id=xxx
 */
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

/**
 * Get member attendance details
 * GET /api/v1/attendance/team/:user_id?start_date=xxx&end_date=xxx
 */
router.get(
  '/team/:user_id',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([
    param('user_id').isUUID().withMessage('Valid user ID required'),
    query('start_date').optional().isISO8601(),
    query('end_date').optional().isISO8601(),
  ]),
  AttendanceController.getMemberAttendanceDetails
);

/**
 * Create manual attendance entry
 * POST /api/v1/attendance/manual-entry
 */
router.post(
  '/manual-entry',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([
    body('user_id').optional().isUUID(),
    body('userId').optional().isUUID(),
    body('date').isISO8601().withMessage('Valid date required (YYYY-MM-DD)'),
    body('punch_in_time').optional().isISO8601(),
    body('punchInTime').optional().isISO8601(),
    body('punch_out_time').optional().isISO8601(),
    body('punchOutTime').optional().isISO8601(),
    body('reason')
      .isString()
      .isLength({ min: 10, max: 500 })
      .withMessage('Reason must be 10-500 characters'),
    body('notes').optional().isString().isLength({ max: 500 }),
  ]),
  AttendanceController.createManualEntry
);

/**
 * Get attendance statistics
 * GET /api/v1/attendance/stats?vibhag_id=xxx&year=2026&month=1
 */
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

/**
 * 🆕 Export attendance report (PDF, Excel, CSV)
 * GET /api/v1/attendance/export?user_id=xxx&vibhag_id=xxx&start_date=xxx&end_date=xxx&format=pdf
 */
router.get(
  '/export',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([
    query('user_id').optional().isUUID().withMessage('Valid user ID required'),
    query('vibhag_id').optional().isUUID().withMessage('Valid vibhag ID required'),
    query('start_date').isISO8601().withMessage('Valid start date required (YYYY-MM-DD)'),
    query('end_date').isISO8601().withMessage('Valid end date required (YYYY-MM-DD)'),
    query('format')
      .optional()
      .isIn(['pdf', 'excel', 'csv'])
      .withMessage('Format must be pdf, excel, or csv'),
  ]),
  AttendanceExportController.exportAttendanceReport
);

export default router;