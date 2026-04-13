import { Router } from 'express';
import { query } from 'express-validator';
import { PartnerController } from '../../controllers/partner.controller';
import { ValidatorMiddleware } from '../../middleware/validator.middleware';

const router = Router();

router.get('/districts', PartnerController.getDistricts);

router.get(
  '/leaders',
  ValidatorMiddleware.validate([
    query('district').isString().trim().notEmpty().withMessage('district query param is required'),
  ]),
  PartnerController.getLeadersByDistrict,
);

router.get('/leader-hierarchy/:leaderId', PartnerController.getLeaderHierarchy);

export default router;
