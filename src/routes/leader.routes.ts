import { Router } from 'express';
import { LeaderController } from '../controllers/leader.controller';
import { AuthMiddleware } from '../middleware/auth.middleware';
import { RegistrationType } from '../types/user.types';

const router = Router();

// All routes require authentication and leader role
router.use(AuthMiddleware.authenticate);
router.use(AuthMiddleware.checkRole(RegistrationType.LEADER));

// Get leader profile
router.get('/profile', LeaderController.getProfile);

// Update leader profile
router.put('/profile', LeaderController.updateProfile);

export default router;
