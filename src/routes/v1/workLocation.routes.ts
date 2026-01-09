import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { WorkLocationController } from '../../controllers/workLocation.controller';
import { AuthMiddleware } from '../../middleware/auth.middleware';
import { ValidatorMiddleware } from '../../middleware/validator.middleware';

const router = Router();

// Apply authentication to all routes
router.use(AuthMiddleware.authenticate);

// Get work location by vibhag ID
router.get(
  '/',
  ValidatorMiddleware.validate([
    query('vibhag_id').optional().isString(),
    query('vibhagId').optional().isString(),
  ]),
  WorkLocationController.getWorkLocation
);

router.post(
  '/',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([
    body('vibhag_id').optional().isString().notEmpty(),
    body('vibhagId').optional().isString().notEmpty(),
    body('location_name').optional().isString().trim().notEmpty(),
    body('locationName').optional().isString().trim().notEmpty(),
    body('name').optional().isString().trim().notEmpty(),
    body('latitude').isNumeric().withMessage('Latitude must be a number'),
    body('longitude').isNumeric().withMessage('Longitude must be a number'),
    body('geofence_radius_meters')
      .optional()
      .isInt({ min: 15, max: 100 })
      .withMessage('Radius must be between 15 and 100 meters'),
    body('geofenceRadiusMeters')
      .optional()
      .isInt({ min: 15, max: 100 })
      .withMessage('Radius must be between 15 and 100 meters'),
    body('radius')
      .optional()
      .isInt({ min: 15, max: 100 })
      .withMessage('Radius must be between 15 and 100 meters'),
    body('address').optional().isString().trim(),
    body('street').optional().isString().trim(),
    body('city').optional().isString().trim(),
    body('state').optional().isString().trim(),
    body('pincode').optional().isString().trim(),
  ]),
  WorkLocationController.createWorkLocation
);

router.put(
  '/:location_id',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([
    param('location_id').isString().notEmpty(),
    body('location_name').optional().isString().trim(),
    body('locationName').optional().isString().trim(),
    body('name').optional().isString().trim(),
    body('latitude').optional().isNumeric(),
    body('longitude').optional().isNumeric(),
    body('geofence_radius_meters')
      .optional()
      .isInt({ min: 15, max: 100 })
      .withMessage('Radius must be between 15 and 100 meters'),
    body('geofenceRadiusMeters')
      .optional()
      .isInt({ min: 15, max: 100 })
      .withMessage('Radius must be between 15 and 100 meters'),
    body('radius')
      .optional()
      .isInt({ min: 15, max: 100 })
      .withMessage('Radius must be between 15 and 100 meters'),
    body('address').optional().isString().trim(),
    body('street').optional().isString().trim(),
    body('city').optional().isString().trim(),
    body('state').optional().isString().trim(),
    body('pincode').optional().isString().trim(),
    body('is_active').optional().isBoolean(),
    body('isActive').optional().isBoolean(),
  ]),
  WorkLocationController.updateWorkLocation
);

// Delete work location (Leader only)
router.delete(
  '/:location_id',
  AuthMiddleware.requireRole('leader'),
  ValidatorMiddleware.validate([param('location_id').isString().notEmpty()]),
  WorkLocationController.deleteWorkLocation
);

// Check if user is within geofence
router.post(
  '/check-geofence',
  ValidatorMiddleware.validate([
    body('location_id').optional().isString().notEmpty(),
    body('locationId').optional().isString().notEmpty(),
    body('latitude').isNumeric(),
    body('longitude').isNumeric(),
  ]),
  WorkLocationController.checkGeofence
);

export default router;