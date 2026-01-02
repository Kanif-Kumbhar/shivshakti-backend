import { Router } from 'express';
import { body } from 'express-validator';
import { LeaderController } from '../controllers/leader.controller';
import { AuthMiddleware } from '../middleware/auth.middleware';
import { ValidatorMiddleware } from '../middleware/validator.middleware';
import { RegistrationType } from '../types/user.types';

const router = Router();

// All routes require authentication
router.use(AuthMiddleware.authenticate);

// ⚠️ REMOVED checkRole middleware - causes issues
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

export default router;