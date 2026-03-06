import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { AuthMiddleware } from '../../middleware/auth.middleware';
import { ValidatorMiddleware } from '../../middleware/validator.middleware';
import { EnquiryController } from '../../controllers/enquiry.controller';

const router = Router();

// All routes require authentication
router.use(AuthMiddleware.authenticate);

// ========================================
// ENQUIRY SUBMISSION & RETRIEVAL
// ========================================

// Submit new enquiry
router.post(
  '/',
  ValidatorMiddleware.validate([
    body('customer_name')
      .notEmpty()
      .withMessage('Customer name is required')
      .isString()
      .trim()
      .isLength({ min: 2, max: 255 })
      .withMessage('Customer name must be between 2 and 255 characters'),
    body('customerName').optional().isString().trim(),
    body('customer_mobile')
      .notEmpty()
      .withMessage('Customer mobile is required')
      .matches(/^[6-9]\d{9}$/)
      .withMessage('Invalid mobile number format'),
    body('customerMobile').optional().matches(/^[6-9]\d{9}$/),
    body('customer_address').optional().isString().trim(),
    body('customerAddress').optional().isString().trim(),
    body('service_type')
      .notEmpty()
      .withMessage('Service type is required')
      .isString()
      .trim(),
    body('serviceType').optional().isString().trim(),
    body('notes').optional().isString().trim(),
  ]),
  EnquiryController.submitEnquiry
);

// Get my enquiries
router.get(
  '/my-enquiries',
  ValidatorMiddleware.validate([
    query('status')
      .optional()
      .isIn(['pending', 'contacted', 'completed', 'cancelled'])
      .withMessage('Invalid status'),
    query('service_type').optional().isString(),
    query('serviceType').optional().isString(),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('offset').optional().isInt({ min: 0 }),
  ]),
  EnquiryController.getMyEnquiries
);

// Get vibhag enquiries (for leaders)
router.get(
  '/vibhag-enquiries',
  AuthMiddleware.requireRole('leader', 'groupLeaderAssistant'),
  ValidatorMiddleware.validate([
    query('status')
      .optional()
      .isIn(['pending', 'contacted', 'completed', 'cancelled']),
    query('service_type').optional().isString(),
    query('serviceType').optional().isString(),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('offset').optional().isInt({ min: 0 }),
  ]),
  EnquiryController.getVibhagEnquiries
);

// Get enquiry counts/statistics
router.get('/stats/counts', EnquiryController.getEnquiryCounts);

// Get enquiry statistics (time-based)
router.get('/stats/analytics', EnquiryController.getEnquiryStatistics);

// Search enquiries
router.get(
  '/search',
  ValidatorMiddleware.validate([
    query('q').optional().isString().trim(),
    query('status')
      .optional()
      .isIn(['pending', 'contacted', 'completed', 'cancelled']),
    query('service_type').optional().isString().trim(),
    query('serviceType').optional().isString().trim(),
    query('from_date').optional().isISO8601(),
    query('fromDate').optional().isISO8601(),
    query('to_date').optional().isISO8601(),
    query('toDate').optional().isISO8601(),
  ]),
  EnquiryController.searchEnquiries
);

// Get enquiry by ID
router.get(
  '/:enquiryId',
  ValidatorMiddleware.validate([param('enquiryId').isUUID()]),
  EnquiryController.getEnquiryById
);

// ========================================
// ENQUIRY MANAGEMENT
// ========================================

// Update enquiry status
router.patch(
  '/:enquiryId/status',
  ValidatorMiddleware.validate([
    param('enquiryId').isUUID(),
    body('status')
      .notEmpty()
      .isIn(['pending', 'contacted', 'completed', 'cancelled'])
      .withMessage('Invalid status'),
    body('notes').optional().isString().trim(),
  ]),
  EnquiryController.updateEnquiryStatus
);

// Update enquiry notes
router.patch(
  '/:enquiryId/notes',
  ValidatorMiddleware.validate([
    param('enquiryId').isUUID(),
    body('notes').notEmpty().isString().trim(),
  ]),
  EnquiryController.updateEnquiryNotes
);

// Delete enquiry (within 24 hours)
router.delete(
  '/:enquiryId',
  ValidatorMiddleware.validate([param('enquiryId').isUUID()]),
  EnquiryController.deleteEnquiry
);

export default router;