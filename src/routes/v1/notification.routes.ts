import { Router } from 'express';
import { NotificationController } from '../../controllers/notification.controller';

const router = Router();

// POST /api/v1/notifications/send-fcm
router.post('/send-fcm', NotificationController.sendFCM);

export default router;
