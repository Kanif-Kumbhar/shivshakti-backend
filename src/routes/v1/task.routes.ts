import { Router } from 'express';
import { AuthMiddleware } from '../../middleware/auth.middleware';
import { TaskController } from '../../controllers/task.controller';

const router = Router();

router.use(AuthMiddleware.authenticate);

router.post('/', AuthMiddleware.checkHierarchyLevel(1), TaskController.createTask);
router.get('/my', TaskController.getMyTasks);
router.get('/created', AuthMiddleware.checkHierarchyLevel(1), TaskController.getCreatedTasks);
router.patch('/recipients/:recipientId/status', TaskController.updateMyTaskStatus);

export default router;
