import { Router } from 'express';
import { verifyAuth, authorizeRole } from '../../middlewares/auth.middleware.js';
import { requireSelfOrAdmin } from '../../middlewares/ownership.middleware.js';
import { getDropshipperLandingMetrics } from '../../controllers/dropshipper/dropshipperLanding.controller.js';
import { registerDropshipper, loginDropshipper } from '../../controllers/dropshipper/dropshipperAuth.controller.js';
import { 
  getDropshipperProfile, 
  updateDropshipperProfile, 
  uploadDropshipperAvatar,
  deactivateDropshipperAccount,
  restoreDropshipperAccount
} from '../../controllers/dropshipper/dropshipperProfile.controller.js';
import { submitDropshipperKyc, getDropshipperKycStatus } from '../../controllers/dropshipper/dropshipperKyc.controller.js';
import { 
  pushDropshipperOrder, 
  pushBulkDropshipperOrders, 
  getDropshipperOrders,
  updateDropshipperOrder,
  cancelDropshipperOrder,
  deleteDropshipperOrder,
  archiveDropshipperOrder,
  sendOrderTrackingAlert,
  simulateCourierStatus
} from '../../controllers/dropshipper/dropshipperOrder.controller.js';
import { 
  createDropshipperTicket, 
  getDropshipperTickets,
  replyDropshipperTicket,
  updateDropshipperTicketStatus
} from '../../controllers/dropshipper/dropshipperTicket.controller.js';
import { receiveInboundWebhook, testWebhookPing } from '../../controllers/dropshipper/dropshipperWebhook.controller.js';
import { 
  getDropshipperIntegrations, 
  saveDropshipperIntegration, 
  getDropshipperWebhookLogs, 
  createTestWebhookPing, 
  clearDropshipperWebhookLogs,
  syncProductToChannel
} from '../../controllers/dropshipper/dropshipperIntegration.controller.js';
import {
  getDropshipperMarginConfig,
  saveDropshipperMarginConfig,
  resetDropshipperMarginConfig
} from '../../controllers/dropshipper/dropshipperMargin.controller.js';
import {
  getDropshipperSettlements,
  submitSettlementClaim,
  requestDropshipperWithdrawal
} from '../../controllers/dropshipper/dropshipperSettlement.controller.js';
import {
  listActivePlansAndTopUps,
  createPlanOrder,
  verifyAndActivatePlan,
  createTopUpOrder,
  verifyAndActivateTopUp,
  getMyShop,
  createMyShop,
  updateMyShop,
  listShopProducts,
  addShopProduct,
  updateShopProduct,
  deleteShopProduct,
  getWithdrawalCommissionPreview
} from '../../controllers/dropshipper/dropshipperPlans.controller.js';
import {
  getDropshipperRotData,
  updateDropshipperRotPlan,
  submitRotDispute
} from '../../controllers/dropshipper/dropshipperRot.controller.js';
import { uploadAvatar, uploadAssetMedia } from '../../middlewares/upload.middleware.js';
import { uploadDropshipperAsset } from '../../controllers/dropshipper/dropshipperUpload.controller.js';
import { getDropshipperDashboardOverview } from '../../controllers/dropshipper/dropshipperDashboard.controller.js';
import { testDropshipperEmail } from '../../controllers/dropshipper/dropshipperEmail.controller.js';
import {
  registerDropshipperFcmToken,
  unregisterDropshipperFcmToken,
  getDropshipperFcmStatus,
  sendDropshipperTestPush,
  getDropshipperNotifications,
  markNotificationRead,
  markAllNotificationsRead
} from '../../controllers/dropshipper/dropshipperFcm.controller.js';

const router = Router();
const requireParamOwner = requireSelfOrAdmin({ paramKey: 'firebaseUid' });
const requireBodyOwner = requireSelfOrAdmin({ bodyKey: 'firebaseUid' });

// 0. Public Dynamic Landing Page Metrics & Wholesale Preview
router.get('/landing-metrics', getDropshipperLandingMetrics);

// 1. Public Authentication Endpoints
router.post('/auth/register', registerDropshipper);
router.post('/auth/login', loginDropshipper);

// 6. Public Inbound Sales-Channel Webhook Receiver (signature verified in controller)
router.post('/webhook/orders/:webhookToken', receiveInboundWebhook);

// Apply Strict Authentication & Dropshipper Role Guard to all Protected Dropshipper Endpoints
router.use(verifyAuth, authorizeRole('DROPSHIPPER', 'RESELLER', 'ADMIN'));

// 0.1 Master Executive Dashboard Overview
router.get('/dashboard/overview/:firebaseUid', requireParamOwner, getDropshipperDashboardOverview);

// 2. Profile Management & Soft Delete Endpoints
router.get('/profile/:firebaseUid', requireParamOwner, getDropshipperProfile);
router.put('/profile', requireBodyOwner, updateDropshipperProfile);
router.post('/profile/avatar', uploadAvatar.single('avatar'), uploadDropshipperAvatar);
router.post('/upload/asset', uploadAssetMedia.single('file'), uploadDropshipperAsset);
router.post('/profile/deactivate', requireBodyOwner, deactivateDropshipperAccount);
router.post('/profile/restore', authorizeRole('ADMIN'), restoreDropshipperAccount);

// 3. 4-Step KYC Onboarding & Status Endpoints
router.post('/kyc', requireBodyOwner, submitDropshipperKyc);
router.get('/kyc/:firebaseUid', requireParamOwner, getDropshipperKycStatus);

// 4. Order Push Hub Endpoints (Database Integrated)
router.post('/orders/push', requireBodyOwner, pushDropshipperOrder);
router.post('/orders/bulk-push', requireBodyOwner, pushBulkDropshipperOrders);
router.get('/orders/:firebaseUid', requireParamOwner, getDropshipperOrders);
router.put('/orders/:orderId', updateDropshipperOrder);
router.put('/orders/:orderId/cancel', cancelDropshipperOrder);
router.put('/orders/:orderId/archive', archiveDropshipperOrder);
router.delete('/orders/:orderId', deleteDropshipperOrder);
router.post('/orders/:orderId/send-tracking-alert', sendOrderTrackingAlert);
router.post('/orders/:orderId/simulate-status', authorizeRole('ADMIN'), simulateCourierStatus);

// 5. Helpdesk & Support Dispute Endpoints (Database Integrated)
router.post('/tickets', requireBodyOwner, createDropshipperTicket);
router.get('/tickets/:firebaseUid', requireParamOwner, getDropshipperTickets);
router.post('/tickets/:ticketId/reply', replyDropshipperTicket);
router.put('/tickets/:ticketId/status', updateDropshipperTicketStatus);

// 6.1 Authenticated Webhook Test Ping
router.post('/webhook/test-ping', testWebhookPing);

// 7. Store Channel Integrations & Database Webhook Logs
router.get('/integrations/:firebaseUid', requireParamOwner, getDropshipperIntegrations);
router.post('/integrations/save', requireBodyOwner, saveDropshipperIntegration);
router.post('/integrations/sync-product', requireBodyOwner, syncProductToChannel);
router.get('/integrations/logs/:firebaseUid', requireParamOwner, getDropshipperWebhookLogs);
router.post('/integrations/test-ping', requireBodyOwner, createTestWebhookPing);
router.delete('/integrations/logs/:firebaseUid', requireParamOwner, clearDropshipperWebhookLogs);

// 8. Profit Margin & Markup Engine Endpoints (Database Integrated)
router.get('/margin-config/:firebaseUid', requireParamOwner, getDropshipperMarginConfig);
router.post('/margin-config/save', requireBodyOwner, saveDropshipperMarginConfig);
router.delete('/margin-config/:firebaseUid', requireParamOwner, resetDropshipperMarginConfig);

// 9. Order Settlement & Logistics Tracking Endpoints (Database Integrated)
router.get('/settlements/commission-preview', getWithdrawalCommissionPreview);
router.get('/settlements/:firebaseUid', requireParamOwner, getDropshipperSettlements);
router.post('/settlements/claim', requireBodyOwner, submitSettlementClaim);
router.post('/settlements/withdraw', requireBodyOwner, requestDropshipperWithdrawal);

// 9.1 Dropshipper Plans, Top-Ups & Hosted Shop Endpoints
router.get('/plans', listActivePlansAndTopUps);
router.post('/plans/create-order', createPlanOrder);
router.post('/plans/verify-and-activate', verifyAndActivatePlan);
router.post('/top-ups/create-order', createTopUpOrder);
router.post('/top-ups/verify-and-activate', verifyAndActivateTopUp);
router.get('/shop', getMyShop);
router.post('/shop', createMyShop);
router.put('/shop', updateMyShop);
router.get('/shop/products', listShopProducts);
router.post('/shop/products', addShopProduct);
router.put('/shop/products/:id', updateShopProduct);
router.delete('/shop/products/:id', deleteShopProduct);

// 10. ROT Liability & Return Protection Plan Endpoints (Database Integrated)
router.get('/rot/:firebaseUid', requireParamOwner, getDropshipperRotData);
router.post('/rot/plan', requireBodyOwner, updateDropshipperRotPlan);
router.post('/rot/dispute', requireBodyOwner, submitRotDispute);

// 11. Automated Email Notification & Live Preview Testing
router.post('/email/test', authorizeRole('ADMIN'), testDropshipperEmail);

// 12. FCM WebPush & In-App Notification Center Endpoints
router.post('/fcm/register', requireBodyOwner, registerDropshipperFcmToken);
router.post('/fcm/unregister', requireBodyOwner, unregisterDropshipperFcmToken);
router.get('/fcm/status/:firebaseUid', requireParamOwner, getDropshipperFcmStatus);
router.post('/fcm/test-push', requireBodyOwner, sendDropshipperTestPush);

// 13. Notification Center (Bell Dropdown) History & Read Status
router.get('/notifications/:firebaseUid', requireParamOwner, getDropshipperNotifications);
router.patch('/notifications/:id/read', markNotificationRead);
router.post('/notifications/:firebaseUid/read-all', requireParamOwner, markAllNotificationsRead);

export default router;
