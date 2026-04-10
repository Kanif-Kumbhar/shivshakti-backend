import { Router } from 'express';
import { HierarchyController } from '../../controllers/hierarchy.controller';
import { AuthMiddleware } from '../../middleware/auth.middleware';

const router = Router();

// Get organizational units (clusters, mini clusters, vibhags)
// Publicly accessible for registration flow
router.get(
  '/units',
  HierarchyController.getUnits
);

// Public route to get unique districts
router.get(
  '/public/districts',
  HierarchyController.getPublicDistricts
);

// Public route to get vibhags by district
router.get(
  '/public/vibhags',
  HierarchyController.getPublicVibhags
);

// Validate all other routes with Authentication
router.use(AuthMiddleware.authenticate);

// Top Management Only Middleware 
// (Allowing Founder Chairman, Board of Directors, CEO, CTO, CMO, COO, MD, ED)
const requireTopManagement = AuthMiddleware.requireRole(
  'founderChairman', 
  'boardOfDirectors', 
  'ceo', 
  'cto', 
  'cmo', 
  'coo',
  'managingDirector',
  'executiveDirector',
  'miniClusterHead'
);

// ----------------------------------------------------
// Organization Overview Routes
// ----------------------------------------------------

// Get aggregated high-level organization stats
router.get(
  '/overview', 
  requireTopManagement, 
  HierarchyController.getOverview
);

// Get members/leaders specifically at a targeted hierarchy level
router.get(
  '/level/:levelId', 
  requireTopManagement, 
  HierarchyController.getLevelMembers
);

// Verify or reject an organizational unit (vibhag)
router.put(
  '/units/:id/verify',
  requireTopManagement,
  HierarchyController.verifyUnit
);

// Manually trigger superior resolution
router.post(
  '/resolve-superiors',
  requireTopManagement,
  HierarchyController.resolveSuperiors
);

export default router;
