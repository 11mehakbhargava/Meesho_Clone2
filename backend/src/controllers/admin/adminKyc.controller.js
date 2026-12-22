
/**
 * Normalizes KYC application documents so that nested pan, aadhaar, and bank objects
 * are guaranteed to exist, even if submitted with flat fields.
 */
export const normalizeKycApplication = (app) => {
  if (!app) return app;
  const docs = app.documents || {};
  const holderName = (docs.accountHolderName || docs.fullName || app.user?.fullName || '').toUpperCase();
  const panNum = docs.pan?.number || docs.panNumber || '';
  const aadhaarNum = docs.aadhaar?.number || docs.aadhaarNumber || '';
  const bankName = docs.bank?.bankName || docs.bankName || '';
  const accNum = docs.bank?.accountNumber || docs.accountNumber || '';
  const ifsc = (docs.bank?.ifsc || docs.ifscCode || '').toUpperCase();
  const upi = docs.bank?.upiId || docs.upiId || '';

  const panImg = docs.pan?.image || docs.panPreview || docs.panPreviewUrl || null;
  const aadhaarImg = docs.aadhaar?.image || docs.aadhaarPreview || docs.aadhaarPreviewUrl || null;
  const chequeImg = docs.bank?.image || docs.chequePreview || docs.chequePreviewUrl || null;

  const normalizedDocs = {
    ...docs,
    panNumber: panNum,
    aadhaarNumber: aadhaarNum,
    bankName,
    accountNumber: accNum,
    ifscCode: ifsc,
    upiId: upi,
    pan: docs.pan || (panNum ? {
      number: panNum.toUpperCase(),
      nameOnDoc: docs.pan?.nameOnDoc || holderName,
      status: docs.pan?.status || 'Submitted',
      image: panImg,
      docName: docs.pan?.docName || docs.panDocName || ''
    } : null),
    aadhaar: docs.aadhaar || (aadhaarNum ? {
      number: aadhaarNum,
      nameOnDoc: docs.aadhaar?.nameOnDoc || holderName,
      status: docs.aadhaar?.status || 'Submitted',
      image: aadhaarImg,
      docName: docs.aadhaar?.docName || docs.aadhaarDocName || ''
    } : null),
    bank: docs.bank || (accNum ? {
      bankName: bankName,
      accountNumber: accNum,
      ifsc: ifsc,
      holderName: docs.bank?.holderName || holderName,
      upiId: upi,
      image: chequeImg,
      docName: docs.bank?.docName || docs.chequeDocName || ''
    } : null)
  };

  return {
    ...app,
    documents: normalizedDocs
  };
};

import prisma from '../../config/prisma.js';
import { logAdminAction } from '../../utils/auditLogger.js';
import { sendDropshipperKycStatusEmail } from '../../services/dropshipperEmail.service.js';
import { sendKycStatusPush } from '../../services/fcm.service.js';
import { requireAuthenticatedUser, ensureAuthenticatedProfile } from '../../middlewares/ownership.middleware.js';
import { resolveAffiliateKycRecord } from '../../utils/affiliateKyc.util.js';

/**
 * 1. GET ALL KYC APPLICATIONS (With Filters & Search)
 * Supports query params: ?status=PENDING&type=dropshipper&search=rahul
 */
export const getAllKycApplications = async (req, res) => {
  try {
    const { status, type, search } = req.query;

    const where = {};

    // Status filter
    if (status && status.toUpperCase() !== 'ALL') {
      where.status = status.toUpperCase();
    }

    // Type filter (dropshipper | affiliate)
    if (type && type.toUpperCase() !== 'ALL') {
      where.type = type.toLowerCase();
    }

    // Search filter (applicant name, email, or phone)
    if (search && search.trim()) {
      const q = search.trim();
      where.user = {
        OR: [
          { fullName: { contains: q, mode: 'insensitive' } },
          { email: { contains: q, mode: 'insensitive' } },
          { phone: { contains: q, mode: 'insensitive' } }
        ]
      };
    }

    const [applications, totalCount, pendingCount, underReviewCount, approvedCount, rejectedCount] = await Promise.all([
      prisma.kYCApplication.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
              phone: true,
              avatarUrl: true,
              role: true,
              createdAt: true
            }
          }
        }
      }),
      prisma.kYCApplication.count(),
      prisma.kYCApplication.count({ where: { status: 'PENDING' } }),
      prisma.kYCApplication.count({ where: { status: 'UNDER_REVIEW' } }),
      prisma.kYCApplication.count({ where: { status: 'APPROVED' } }),
      prisma.kYCApplication.count({ where: { status: 'REJECTED' } })
    ]);

    return res.status(200).json({
      success: true,
      applications,
      stats: {
        total: totalCount,
        pending: pendingCount,
        underReview: underReviewCount,
        approved: approvedCount,
        rejected: rejectedCount
      }
    });

  } catch (error) {
    console.error("Get KYC Applications Error:", error);
    return res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * 2. UPDATE KYC STATUS (Approve, Reject, or Mark Under Review)
 * PUT /api/v1/admin-kyc/:id/status
 * Body: { status: 'APPROVED' | 'REJECTED' | 'UNDER_REVIEW', adminNotes: 'string' }
 */
export const updateKycStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, adminNotes } = req.body;

    if (!status || !['PENDING', 'UNDER_REVIEW', 'APPROVED', 'REJECTED'].includes(status.toUpperCase())) {
      return res.status(400).json({ success: false, error: "Valid status is required (PENDING, UNDER_REVIEW, APPROVED, REJECTED)" });
    }

    const normalizedStatus = status.toUpperCase(); 

    // Verify KYC application exists
    const existing = await prisma.kYCApplication.findUnique({
      where: { id },
      include: { user: true }
    });

    if (!existing) {
      return res.status(404).json({ success: false, error: "KYC Application not found" });
    }

    // Update KYC Application
    const updatedApplication = await prisma.kYCApplication.update({
      where: { id },
      data: {
        status: normalizedStatus,
        adminNotes: adminNotes !== undefined ? adminNotes : existing.adminNotes
      },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            role: true
          }
        }
      }
    });

    // If APPROVED, update applicant's role in Profile table and sync verified KYC fields
    if (normalizedStatus === 'APPROVED' && existing.userId) {
      if (existing.type?.toLowerCase() === 'dropshipper') {
        const docs = typeof existing.documents === 'object' && existing.documents !== null ? existing.documents : {};
        const bank = docs.bank || {};
        const panObj = docs.pan || {};
        const taxObj = docs.tax || {};

        await prisma.profile.update({
          where: { id: existing.userId },
          data: {
            role: 'DROPSHIPPER',
            storeName: docs.brandName || docs.businessName || undefined,
            pan: (panObj.number || docs.panNumber || '').toUpperCase() || undefined,
            gstin: (taxObj.gstin || docs.gstin || '').toUpperCase() || undefined,
            bankDetails: {
              bankName: bank.bankName || docs.bankName || '',
              accountNumber: bank.accountNumber || docs.accountNumber || '',
              ifscCode: (bank.ifsc || docs.ifscCode || '').toUpperCase(),
              upiId: bank.upiId || docs.upiId || '',
              accountHolder: bank.holderName || docs.accountHolder || ''
            }
          }
        }).catch((err) => console.warn('Dropshipper profile auto-update warning:', err.message));
      } else if (existing.type?.toLowerCase() === 'supplier') {
        const docs = existing.documents || {};
        await prisma.profile.update({
          where: { id: existing.userId },
          data: { 
            role: 'SUPPLIER',
            storeName: docs.businessName || docs.tradeName || undefined,
            gstin: docs.gstin || undefined,
            pan: docs.pan?.number || undefined,
            bankDetails: docs.bank || undefined,
            tier: 'Silver',
            tierLabel: 'Verified Supplier'
          }
        }).catch((err) => console.warn('Supplier profile auto-update warning:', err.message));
      } else if (existing.type?.toLowerCase() === 'affiliate') {
        await prisma.profile.update({
          where: { id: existing.userId },
          data: { 
            role: 'RESELLER'
          }
        }).catch((err) => console.warn('Affiliate profile auto-update warning:', err.message));
      }
    }

    // Record Audit Log (Task 9 integration)
    const reasonText = adminNotes || req.body?.rejectionReason || '';
    await logAdminAction({
      adminEmail: req.user?.email || 'admin@meesho.com',
      adminName: req.user?.fullName || 'Super Admin',
      action: `KYC_${normalizedStatus}`,
      targetType: 'KYC',
      targetId: id,
      details: `${normalizedStatus} KYC application for ${existing.user?.fullName || existing.type} (Type: ${existing.type})${reasonText ? ` - Notes: ${reasonText}` : ''}`
    });

    // Asynchronously dispatch KYC approval/rejection email to applicant
    if (existing.user?.email && (normalizedStatus === 'APPROVED' || normalizedStatus === 'REJECTED')) {
      sendDropshipperKycStatusEmail({
        partnerEmail: existing.user.email,
        partnerName: existing.user.fullName || 'Partner',
        storeName: existing.user.storeName || 'Kunal Retail',
        status: normalizedStatus,
        rejectionReason: adminNotes || 'Please check your KYC document details and re-upload clear photos.'
      }).catch((e) => console.error('Error sending KYC status email:', e.message));
    }

    // Asynchronously dispatch Instant FCM Push Notification
    if (existing.userId && (normalizedStatus === 'APPROVED' || normalizedStatus === 'REJECTED')) {
      sendKycStatusPush({
        userId: existing.userId,
        status: normalizedStatus,
        reason: adminNotes || 'Please check your KYC document details.'
      }).catch((e) => console.error('Error sending KYC push alert:', e.message));
    }

    return res.status(200).json({
      success: true,
      message: `KYC Application ${normalizedStatus} successfully`,
      application: updatedApplication
    });

  } catch (error) {
    console.error("Update KYC Status Error:", error);
    return res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * 3. GET SINGLE KYC APPLICATION DETAILS
 * GET /api/v1/admin-kyc/:id
 */
export const getKycDetails = async (req, res) => {
  try {
    const { id } = req.params;

    const application = await prisma.kYCApplication.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            avatarUrl: true,
            role: true,
            createdAt: true
          }
        }
      }
    });

    if (!application) {
      return res.status(404).json({ success: false, error: "KYC Application not found" });
    }

    return res.status(200).json({
      success: true,
      application
    });

  } catch (error) {
    console.error("Get KYC Details Error:", error);
    return res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * 4. SUBMIT AFFILIATE KYC APPLICATION (Real Database Persistence)
 * POST /api/v1/admin-kyc/submit-affiliate
 */
export const submitAffiliateKyc = async (req, res) => {
  try {
    const authUserId = requireAuthenticatedUser(req, res);
    if (!authUserId) return;

    const {
      applicationId,
      fullName,
      email,
      phone,
      handle,
      platform,
      followers,
      panNumber,
      panDocName,
      panPreview,
      aadhaarNumber,
      aadhaarDocName,
      aadhaarPreview,
      bankName,
      accountHolderName,
      accountNumber,
      ifscCode,
      upiId,
      chequeDocName,
      chequePreview,
      documents
    } = req.body || {};

    const cleanPhone = phone ? phone.toString().replace(/\D/g, '').slice(-10) : '';
    const cleanEmail = email ? email.trim().toLowerCase() : '';

    // 1. Bind strictly to authenticated req.user.id (never hijack another user's profile via body userId/email/phone)
    let profile = await ensureAuthenticatedProfile(prisma, authUserId, {
      email: req.user?.email || cleanEmail || null,
      fullName: fullName || req.user?.fullName || 'Affiliate Creator',
      phone: req.user?.phone || cleanPhone || null,
      role: req.user?.role || 'CUSTOMER',
      defaultEmailDomain: 'affiliate.meesho',
      defaultName: 'Affiliate Creator',
    });

    if (!profile) {
      return res.status(404).json({ success: false, error: 'Authenticated user profile could not be resolved' });
    }

    // Safely update profile without overriding with colliding email or phone
    const updateData = {};
    if (fullName && (!profile.fullName || profile.fullName === 'Affiliate Creator' || profile.fullName === 'MShoppy Customer')) {
      updateData.fullName = fullName;
    }
    if (cleanPhone && !profile.phone) {
      const phoneExists = await prisma.profile.findFirst({ where: { phone: cleanPhone } });
      if (!phoneExists) updateData.phone = cleanPhone;
    }
    if (cleanEmail && !profile.email) {
      const emailExists = await prisma.profile.findFirst({ where: { email: cleanEmail } });
      if (!emailExists) updateData.email = cleanEmail;
    }

    if (Object.keys(updateData).length > 0) {
      try {
        profile = await prisma.profile.update({
          where: { id: profile.id },
          data: updateData
        });
      } catch (updateErr) {
        console.warn('Profile soft update skipped in submitAffiliateKyc:', updateErr.message);
      }
    }

    const holderName = (accountHolderName || fullName || profile.fullName || '').toUpperCase();
    const finalPan = (panNumber || documents?.panNumber || '').toUpperCase();
    const finalAadhaar = aadhaarNumber || documents?.aadhaarNumber || '';
    const finalBankName = bankName || documents?.bankName || '';
    const finalAccNum = accountNumber || documents?.accountNumber || '';
    const finalIfsc = (ifscCode || documents?.ifscCode || '').toUpperCase();
    const finalUpi = upiId || documents?.upiId || '';

    const panImg = panPreview || documents?.panPreview || documents?.panPreviewUrl || documents?.pan?.image || null;
    const aadhaarImg = aadhaarPreview || documents?.aadhaarPreview || documents?.aadhaarPreviewUrl || documents?.aadhaar?.image || null;
    const chequeImg = chequePreview || documents?.chequePreview || documents?.chequePreviewUrl || documents?.bank?.image || null;

    const docPayload = {
      ...(documents || {}),
      applicationId: applicationId || `KYC-AFF-${Math.floor(100000 + Math.random() * 900000)}`,
      fullName: fullName || profile.fullName || '',
      email: cleanEmail || profile.email || '',
      phone: cleanPhone || profile.phone || '',
      handle: handle || '',
      platform: platform || 'Direct / Social',
      followers: followers || '0',
      panNumber: finalPan,
      panDocName: panDocName || documents?.panDocName || '',
      panPreview: panImg,
      aadhaarNumber: finalAadhaar,
      aadhaarDocName: aadhaarDocName || documents?.aadhaarDocName || '',
      aadhaarPreview: aadhaarImg,
      bankName: finalBankName,
      accountHolderName: holderName,
      accountNumber: finalAccNum,
      ifscCode: finalIfsc,
      upiId: finalUpi,
      chequeDocName: chequeDocName || documents?.chequeDocName || '',
      chequePreview: chequeImg,
      // Structured objects required by Admin KYC Review modals
      pan: {
        number: finalPan,
        nameOnDoc: holderName,
        status: 'Submitted',
        image: panImg,
        docName: panDocName || documents?.panDocName || ''
      },
      aadhaar: {
        number: finalAadhaar,
        nameOnDoc: holderName,
        status: 'Submitted',
        image: aadhaarImg,
        docName: aadhaarDocName || documents?.aadhaarDocName || ''
      },
      bank: {
        bankName: finalBankName,
        accountNumber: finalAccNum,
        ifsc: finalIfsc,
        holderName: holderName,
        upiId: finalUpi,
        image: chequeImg,
        docName: chequeDocName || documents?.chequeDocName || ''
      },
      submittedAt: new Date().toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })
    };

    // Check if an existing KYC application exists for this user and type 'affiliate'
    const existing = await prisma.kYCApplication.findFirst({
      where: {
        userId: profile.id,
        type: 'affiliate'
      }
    });

    let kycApp;
    if (existing) {
      kycApp = await prisma.kYCApplication.update({
        where: { id: existing.id },
        data: {
          status: 'PENDING',
          documents: docPayload,
          adminNotes: ''
        },
        include: { user: true }
      });
    } else {
      kycApp = await prisma.kYCApplication.create({
        data: {
          userId: profile.id,
          type: 'affiliate',
          status: 'PENDING',
          documents: docPayload,
          adminNotes: ''
        },
        include: { user: true }
      });
    }

    // Create Notification
    await prisma.notification.create({
      data: {
        userId: profile.id,
        title: 'Affiliate KYC Under Review ⏳',
        body: `Your KYC Application #${docPayload.applicationId} has been successfully submitted to Admin Desk for compliance verification.`,
        type: 'earning',
        data: {
          applicationId: docPayload.applicationId,
          kycId: kycApp.id
        }
      }
    }).catch(() => {});

    return res.status(201).json({
      success: true,
      message: 'Affiliate KYC application submitted successfully to Admin Desk!',
      application: kycApp
    });
  } catch (error) {
    console.error("Submit Affiliate KYC Error:", error);
    return res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * 5. GET AFFILIATE KYC STATUS FOR CREATOR DESK
 * GET /api/v1/admin-kyc/affiliate-status
 */
export const getAffiliateKycStatus = async (req, res) => {
  try {
    const authUserId = requireAuthenticatedUser(req, res);
    if (!authUserId) return;

    const { applicationId } = req.query || {};

    // Bind strictly to authenticated req.user.id (never read another user's KYC via query userId/email/phone)
    let application = await prisma.kYCApplication.findFirst({
      where: {
        userId: authUserId,
        type: 'affiliate'
      },
      orderBy: { createdAt: 'desc' },
      include: { user: true }
    });

    if (!application) {
      application = await resolveAffiliateKycRecord(prisma, req.user, {
        uid: authUserId,
        email: req.user?.email,
        phone: req.user?.phone,
      });
    }

    if (!application && applicationId) {
      application = await prisma.kYCApplication.findFirst({
        where: {
          OR: [
            { id: applicationId },
            { documents: { path: ['applicationId'], equals: applicationId } }
          ],
          userId: authUserId,
          type: 'affiliate'
        },
        include: { user: true }
      });
    }

    return res.status(200).json({
      success: true,
      kycStatus: application?.status || 'NOT_SUBMITTED',
      application: application || null
    });
  } catch (error) {
    console.error("Get Affiliate KYC Status Error:", error);
    return res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * 6. GET ALL AFFILIATE KYC APPLICATIONS FOR ADMIN
 * GET /api/v1/admin-kyc/affiliates
 */
export const getAllAffiliateKyc = async (req, res) => {
  try {
    const applications = await prisma.kYCApplication.findMany({
      where: { type: 'affiliate' },
      orderBy: { createdAt: 'desc' },
      include: {
        user: true
      }
    });

    return res.status(200).json({
      success: true,
      applications
    });
  } catch (error) {
    console.error("Get All Affiliate KYC Error:", error);
    return res.status(500).json({ success: false, error: error.message });
  }
};
