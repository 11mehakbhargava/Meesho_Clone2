import { Router } from 'express';
import { verifyAuth, authorizeRole } from '../../middlewares/auth.middleware.js';
import {
  listPlans,
  createPlan,
  updatePlan,
  togglePlan,
  deletePlan,
  listTopUps,
  createTopUp,
  updateTopUp,
  toggleTopUp,
  getCommissionSettings,
  updateCommissionSettings,
  getRevenueOverview,
} from '../../controllers/admin/adminDropshipperPlans.controller.js';

const router = Router();

router.use(verifyAuth, authorizeRole('ADMIN'));

// Plans CRUD
router.get('/plans', listPlans);
router.post('/plans', createPlan);
router.put('/plans/:id', updatePlan);
router.patch('/plans/:id/toggle', togglePlan);
router.delete('/plans/:id', deletePlan);

// Top-Up Packs CRUD
router.get('/top-ups', listTopUps);
router.post('/top-ups', createTopUp);
router.put('/top-ups/:id', updateTopUp);
router.patch('/top-ups/:id/toggle', toggleTopUp);

// Global Withdrawal Commission Settings
router.get('/commission-settings', getCommissionSettings);
router.put('/commission-settings', updateCommissionSettings);

// Revenue & Commission Ledger
router.get('/revenue', getRevenueOverview);

export default router;
