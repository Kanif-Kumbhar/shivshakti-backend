import { Router } from 'express';
import { VibhagController } from '../controllers/vibhag.controller';
import { AuthMiddleware } from '../middleware/auth.middleware';

const router = Router();

// Public route - Find vibhag by district and name
router.post('/find', VibhagController.findVibhag);

// Protected route - Get vibhag details by ID
router.get('/under-mini-cluster', 
  AuthMiddleware.authenticate, 
  AuthMiddleware.requireRole('miniClusterHead'), 
  VibhagController.getBhagsUnderMiniCluster
);

router.get('/:id', AuthMiddleware.authenticate, VibhagController.getVibhagById);

export default router;