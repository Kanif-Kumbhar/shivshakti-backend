import { Router } from 'express';
import { NotificationController } from '../../controllers/notification.controller';
import { AuthMiddleware } from '../../middleware/auth.middleware';

const router = Router();

// GET /api/v1/notifications - Get user notifications
router.get('/', AuthMiddleware.authenticate, NotificationController.getUserNotifications);

// PATCH /api/v1/notifications/:id/read - Mark notification as read
router.patch('/:id/read', AuthMiddleware.authenticate, NotificationController.markAsRead);

// POST /api/v1/notifications/broadcast
router.post(
  '/broadcast',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireRole('leader', 'miniClusterHead'),
  NotificationController.sendBroadcast,
);

// POST /api/v1/notifications/send-fcm
router.post('/send-fcm', NotificationController.sendFCM);

export default router;
