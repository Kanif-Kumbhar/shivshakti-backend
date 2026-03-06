import { Router } from 'express';
import { body, param } from 'express-validator';
import multer from 'multer';
import { AuthMiddleware } from '../../middleware/auth.middleware';
import { ValidatorMiddleware } from '../../middleware/validator.middleware';
import { GrievanceController } from '../../controllers/grievance.controller';

const router = Router();
router.use(AuthMiddleware.authenticate);

// Configure multer for file upload
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB per file
    files: 5, // Max 5 files
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/jpg', 'application/pdf'];
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only JPEG, PNG, and PDF allowed.'));
    }
  },
});

// Submit grievance with file upload
router.post(
  '/',
  upload.array('attachments', 5), // Field name: 'attachments', max 5 files
  ValidatorMiddleware.validate([
    body('category').notEmpty().trim().isLength({ max: 100 }),
    body('subject').notEmpty().trim().isLength({ min: 5, max: 255 }),
    body('description').notEmpty().trim().isLength({ min: 20, max: 5000 }),
    body('priority').optional().isIn(['normal', 'urgent', 'critical']),
  ]),
  GrievanceController.submitGrievance
);

// Get my grievances
router.get('/my-grievances', GrievanceController.getMyGrievances);

// Get vibhag grievances (for leaders)
router.get(
  '/vibhag-grievances',
  AuthMiddleware.requireRole('leader', 'groupLeaderAssistant'),
  GrievanceController.getVibhagGrievances
);

// Get grievance by ID
router.get('/:grievanceId', GrievanceController.getGrievanceById);

// Get counts
router.get('/stats/counts', GrievanceController.getGrievanceCounts);

// Delete grievance
router.delete('/:grievanceId', GrievanceController.deleteGrievance);

export default router;