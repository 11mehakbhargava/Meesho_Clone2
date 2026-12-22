import { randomUUID } from 'node:crypto';
import admin from '../config/firebaseAdmin.js';
import prisma from '../config/prisma.js';
import {
  signServerToken,
  authenticateLoginToken,
  resolveLoginProfileByVerifiedToken,
} from '../utils/tokenVerifier.util.js';
import { issueStoredAuthOtp, verifyStoredAuthOtp } from '../utils/authOtp.util.js';
import { normalizeEmail } from '../utils/customerInput.util.js';
import { sendLoginOtpEmail } from '../utils/emailTemplates.js';
import { resolveTargetUserId, assertConsumerPortalRole } from '../middlewares/ownership.middleware.js';
import { resolveAffiliateKycStatus } from '../utils/affiliateKyc.util.js';

/**
 * Issue a cryptographically signed HS256 server session JWT for authenticated logins.
 * Never returns raw profile IDs or unsigned tokens.
 */
const generateFirebaseToken = async (userId, claims = {}) => {
  return signServerToken({
    uid: userId,
    sub: userId,
    ...claims,
  });
};

function ensureJwtSecretConfigured(res) {
  if (!process.env.JWT_SECRET || !process.env.JWT_SECRET.trim()) {
    res.status(500).json({
      success: false,
      message: 'Server authentication is not configured (JWT_SECRET missing).',
    });
    return false;
  }
  return true;
}

const assertConsumerPortalEligible = assertConsumerPortalRole;

async function resolveVerifiedPortalAuth(req, res, { include } = {}) {
  const authCtx = await authenticateLoginToken(req, res, { allowMissing: true });
  if (!authCtx) return null;
  if (!ensureJwtSecretConfigured(res)) return null;

  if (authCtx.provided) {
    const reqEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (reqEmail && authCtx.tokenEmail && reqEmail !== authCtx.tokenEmail) {
      res.status(403).json({
        success: false,
        message: 'Forbidden: Request email does not match authenticated token.',
      });
      return null;
    }

    const profile = await resolveLoginProfileByVerifiedToken(prisma, authCtx, {
      include,
      allowPhoneFallback: true,
    });

    if (!profile && authCtx.tokenEmail && !authCtx.isEmailTrusted) {
      const conflict = await prisma.profile.findFirst({
        where: { email: { equals: authCtx.tokenEmail, mode: 'insensitive' } },
      });
      if (conflict) {
        res.status(403).json({
          success: false,
          message: 'An account with this email already exists. Please verify your email before signing in.',
        });
        return null;
      }
    }

    return {
      mode: 'token',
      authCtx,
      profile,
      verifiedEmail: authCtx.verifiedEmail || '',
      verifiedPhone: authCtx.verifiedPhone || '',
    };
  }

  const otpCheck = await verifyStoredAuthOtp(prisma, {
    email: req.body?.email,
    phone: req.body?.phone,
    otp: req.body?.otp,
  });

  if (!otpCheck.ok) {
    res.status(otpCheck.status).json({
      success: false,
      message: otpCheck.message,
    });
    return null;
  }

  const verifiedEmail = otpCheck.channel === 'email' ? otpCheck.value : '';
  const verifiedPhone = otpCheck.channel === 'phone' ? otpCheck.value : '';

  const candidates = await prisma.profile.findMany({
    where:
      otpCheck.channel === 'email'
        ? { email: { equals: verifiedEmail, mode: 'insensitive' } }
        : { phone: verifiedPhone },
    ...(include ? { include } : {}),
  });

  return {
    mode: 'otp',
    authCtx: null,
    candidates,
    profile: candidates[0] || null,
    verifiedEmail,
    verifiedPhone,
  };
}

// Helper to sanitize phone number
const cleanPhoneNumber = (phone) => {
  if (!phone) return '';
  return phone.toString().replace(/\D/g, '').slice(-10);
};

/**
 * POST /api/v1/auth/send-otp
 * Issue and persist a single-use 6-digit OTP for phone/email authentication.
 */
export const sendAuthOtp = async (req, res) => {
  try {
    const { phone, email, fullName } = req.body || {};
    const cleanEmail = normalizeEmail(email);
    const cleanPhone = phone ? cleanPhoneNumber(phone) : '';

    if ((email && !cleanEmail) || (!cleanEmail && cleanPhone.length !== 10)) {
      return res.status(400).json({
        success: false,
        message: 'A valid 10-digit mobile number or email address is required.',
      });
    }

    if (!cleanEmail) {
      return res.status(400).json({ success: false, message: 'Verify your phone with Firebase SMS sign-in.' });
    }

    const issued = await issueStoredAuthOtp(prisma, { email: cleanEmail });
    const delivery = await sendLoginOtpEmail({
      email: cleanEmail,
      name: (typeof fullName === 'string' ? fullName.trim().slice(0, 120) : '') || cleanEmail.split('@')[0],
      otp: issued.otp,
    });
    if (!delivery?.success && process.env.NODE_ENV === 'production') {
      return res.status(503).json({ success: false, message: 'OTP email delivery is unavailable' });
    }

    return res.status(200).json({
      success: true,
      message: `OTP sent successfully to ${cleanEmail || `+91 ${cleanPhone}`}`,
      channel: issued.channel,
    });
  } catch (error) {
    console.error('❌ sendAuthOtp Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to generate OTP',
      error: error.message,
    });
  }
};

/**
 * ==========================================
 * 1. RESELLER AUTHENTICATION (100% Database Driven)
 * ==========================================
 * POST /api/v1/auth/reseller-login
 */
export const resellerLogin = async (req, res) => {
  try {
    const { fullName } = req.body || {};

    const resellerInclude = {
      wallet: true,
      kycApplications: {
        where: { type: { in: ['affiliate', 'reseller', 'AFFILIATE', 'RESELLER'] } },
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
      _count: {
        select: { orders: true, wishlist: true, cart: true }
      }
    };

    const resolved = await resolveVerifiedPortalAuth(req, res, { include: resellerInclude });
    if (!resolved) return;

    const cleanPhone = resolved.verifiedPhone || '';
    if (resolved.mode === 'otp' && cleanPhone.length !== 10) {
      return res.status(400).json({
        success: false,
        message: 'Invalid mobile number. Please enter a valid 10-digit number.',
      });
    }

    let profile = resolved.profile;

    if (!profile) {
      return res.status(403).json({
        success: false,
        message: 'Sign in as a customer and complete reseller KYC before accessing Reseller Hub.',
      });
    }
    if (!assertConsumerPortalEligible(res, profile, 'Reseller Hub')) return;

    const hasApprovedResellerKyc = Array.isArray(profile.kycApplications) &&
      profile.kycApplications.some((kyc) => String(kyc.status || '').toUpperCase() === 'APPROVED');

    if (!hasApprovedResellerKyc) {
      return res.status(403).json({
        success: false,
        message: 'Reseller eligibility required: complete affiliate/reseller KYC approval before accessing Reseller Hub.',
      });
    }

    const updateData = {};
    if (profile.role !== 'RESELLER') {
      updateData.role = 'RESELLER';
    }
    if (fullName && (!profile.fullName || profile.fullName.startsWith('Reseller +91'))) {
      updateData.fullName = fullName;
    }
    if (Object.keys(updateData).length > 0) {
      profile = await prisma.profile.update({
        where: { id: profile.id },
        data: updateData,
        include: resellerInclude
      });
    }

    // Ensure wallet exists in PostgreSQL database
    if (!profile.wallet) {
      const wallet = await prisma.wallet.create({
        data: {
          userId: profile.id,
          balance: 0.0,
          pending: 0.0
        }
      }).catch(() => null);
      profile.wallet = wallet;
    }

    const token = await generateFirebaseToken(profile.id, {
      role: profile.role,
      phone: profile.phone,
      fullName: profile.fullName,
    });

    const bankDetails = (profile.bankDetails && typeof profile.bankDetails === 'object') ? profile.bankDetails : {};

    return res.status(200).json({
      success: true,
      message: 'Reseller authentication successful! Welcome to MShoppy Reseller Hub.',
      token,
      user: {
        id: profile.id,
        phone: profile.phone,
        fullName: profile.fullName,
        role: profile.role,
        avatarUrl: profile.avatarUrl,
        ordersCount: profile._count?.orders ?? 0,
      },
      wallet: {
        balance: profile.wallet?.balance ?? 0.0,
        pendingAmount: profile.wallet?.pending ?? 0.0,
        upiId: bankDetails.upiId || (cleanPhone ? `${cleanPhone}@upi` : ''),
        bankLinked: Boolean(bankDetails.bankName && (bankDetails.accountLast4 || bankDetails.accountNumber)),
        bankName: bankDetails.bankName || '',
        accountLast4: bankDetails.accountLast4 || (bankDetails.accountNumber ? bankDetails.accountNumber.slice(-4) : ''),
      },
    });
  } catch (error) {
    console.error('❌ Reseller Login Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error during reseller login',
      error: error.message,
    });
  }
};

/**
 * ==========================================
 * 2. CUSTOMER / USER AUTHENTICATION (100% Database Driven)
 * ==========================================
 * POST /api/v1/auth/customer-login
 * POST /api/v1/auth/user-login
 */
export const customerLogin = async (req, res) => {
  try {
    const { fullName } = req.body || {};

    const customerInclude = {
      wallet: true,
      _count: {
        select: {
          orders: true,
          wishlist: true,
          cart: true
        }
      }
    };

    const resolved = await resolveVerifiedPortalAuth(req, res, { include: customerInclude });
    if (!resolved) return;

    const cleanEmail = resolved.verifiedEmail || '';
    const cleanPhone = resolved.verifiedPhone || '';
    const userId = resolved.authCtx?.uid || randomUUID();

    let profile = null;
    if (resolved.mode === 'token') {
      profile = resolved.profile;
    } else if (Array.isArray(resolved.candidates) && resolved.candidates.length > 0) {
      const sorted = [...resolved.candidates].sort((a, b) => {
        const aGhost = (a.id.startsWith('customer_') || (a.email && a.email.endsWith('@customer.meesho'))) ? 1 : 0;
        const bGhost = (b.id.startsWith('customer_') || (b.email && b.email.endsWith('@customer.meesho'))) ? 1 : 0;
        if (aGhost !== bGhost) return aGhost - bGhost;

        const aReseller = a.role === 'RESELLER' ? 1 : 0;
        const bReseller = b.role === 'RESELLER' ? 1 : 0;
        if (aReseller !== bReseller) return bReseller - aReseller;

        const aOrders = a._count?.orders || 0;
        const bOrders = b._count?.orders || 0;
        if (aOrders !== bOrders) return bOrders - aOrders;

        return new Date(a.createdAt) - new Date(b.createdAt);
      });
      profile = sorted[0];
    }

    if (!profile) {
      // Create new customer profile in PostgreSQL with verified email/phone if available
      const newEmail = (cleanEmail && cleanEmail.includes('@') && !cleanEmail.endsWith('@customer.meesho'))
        ? cleanEmail
        : (cleanPhone ? `${cleanPhone}@customer.mshoppy` : null);

      profile = await prisma.profile.create({
        data: {
          id: userId,
          phone: cleanPhone || null,
          email: newEmail,
          fullName: fullName || (cleanPhone ? `Customer +91 ${cleanPhone.slice(0, 2)}****${cleanPhone.slice(-4)}` : 'Valued Customer'),
          role: 'CUSTOMER',
          avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
          wallet: {
            create: {
              balance: 0.0,
              pending: 0.0
            }
          }
        },
        include: customerInclude
      });
    } else {
      if (!assertConsumerPortalEligible(res, profile, 'Customer Login')) return;

      // Update customer profile details ONLY from verified identity fields
      const updateData = {};
      if (fullName && (!profile.fullName || profile.fullName.startsWith('Customer +91') || profile.fullName === 'Customer')) {
        updateData.fullName = fullName;
      }
      if (cleanEmail && cleanEmail.includes('@') && (!profile.email || profile.email.endsWith('@customer.meesho') || profile.email.endsWith('@customer.mshoppy'))) {
        updateData.email = cleanEmail;
      }
      if (resolved.verifiedPhone && !profile.phone) {
        updateData.phone = resolved.verifiedPhone;
      }
      if (Object.keys(updateData).length > 0) {
        profile = await prisma.profile.update({
          where: { id: profile.id },
          data: updateData,
          include: customerInclude
        }).catch(() => profile);
      }

      // Ensure wallet exists for this customer in database
      if (!profile.wallet) {
        const wallet = await prisma.wallet.create({
          data: {
            userId: profile.id,
            balance: 0.0,
            pending: 0.0
          }
        }).catch(() => null);
        profile.wallet = wallet;
      }
    }

    const token = await generateFirebaseToken(profile.id, {
      role: profile.role,
      phone: profile.phone,
      email: profile.email,
      fullName: profile.fullName,
    });

    return res.status(200).json({
      success: true,
      message: 'Customer authentication successful! Welcome to MShoppy.',
      token,
      user: {
        id: profile.id,
        phone: profile.phone || cleanPhone || '',
        email: (profile.email && !profile.email.endsWith('@customer.meesho')) ? profile.email : (cleanEmail || ''),
        fullName: profile.fullName || 'Valued Customer',
        role: profile.role,
        storeName: profile.storeName || null,
        avatarUrl: profile.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
        walletBalance: profile.wallet?.balance ?? 0.0,
        ordersCount: profile._count?.orders ?? 0,
        wishlistCount: profile._count?.wishlist ?? 0,
        cartCount: profile._count?.cart ?? 0,
        createdAt: profile.createdAt?.toISOString?.() || new Date().toISOString()
      },
    });
  } catch (error) {
    console.error('❌ Customer Login Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error during customer login',
      error: error.message,
    });
  }
};

/**
 * ==========================================
 * 3. AFFILIATE PARTNER AUTHENTICATION (100% Database Driven)
 * ==========================================
 * POST /api/v1/auth/affiliate-login
 */
export const affiliateLogin = async (req, res) => {
  try {
    const { fullName, referralCode } = req.body || {};

    const affiliateInclude = {
      wallet: true,
      kycApplications: {
        where: { type: 'affiliate' },
        orderBy: { createdAt: 'desc' },
        take: 1
      },
      _count: {
        select: { orders: true, wishlist: true, cart: true }
      }
    };

    const resolved = await resolveVerifiedPortalAuth(req, res, { include: affiliateInclude });
    if (!resolved) return;

    const cleanEmail = resolved.verifiedEmail || '';
    const cleanPhone = resolved.verifiedPhone || '';
    const userId = resolved.authCtx?.uid || randomUUID();

    let profile = resolved.profile;
    if (!profile) {
      profile = await prisma.profile.create({
        data: {
          id: userId,
          phone: cleanPhone || null,
          email: cleanEmail || null,
          fullName: fullName || `Affiliate Partner ${cleanPhone ? `+91 ${cleanPhone.slice(-4)}` : ''}`.trim(),
          role: 'CUSTOMER',
          avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150',
          wallet: {
            create: {
              balance: 0.0,
              pending: 0.0
            }
          }
        },
        include: affiliateInclude
      });
    } else {
      if (!assertConsumerPortalEligible(res, profile, 'Affiliate Partner Suite')) return;

      const updateData = {};
      if (fullName && (!profile.fullName || profile.fullName.startsWith('Affiliate Partner'))) {
        updateData.fullName = fullName;
      }
      if (cleanEmail && !profile.email) {
        updateData.email = cleanEmail;
      }
      if (Object.keys(updateData).length > 0) {
        profile = await prisma.profile.update({
          where: { id: profile.id },
          data: updateData,
          include: affiliateInclude
        });
      }

      if (!profile.wallet) {
        const wallet = await prisma.wallet.create({
          data: {
            userId: profile.id,
            balance: 0.0,
            pending: 0.0
          }
        }).catch(() => null);
        profile.wallet = wallet;
      }
    }

    const generatedCode = referralCode || (cleanPhone
      ? `MSHOPPY${cleanPhone.slice(-4)}`
      : `MSHOPPY${profile.id.slice(-4).toUpperCase()}`);
    const kycStatus = await resolveAffiliateKycStatus(prisma, profile, {
      uid: profile.id,
      email: cleanEmail || profile.email,
      phone: cleanPhone || profile.phone,
    });

    // Real database stats
    const totalOrdersCount = profile._count?.orders ?? 0;
    const walletBalance = profile.wallet?.balance ?? 0.0;
    const pendingCommission = profile.wallet?.pending ?? 0.0;

    const stats = {
      totalCommission: walletBalance,
      pendingCommission: pendingCommission,
      withdrawnAmount: 0,
      clicks: 0,
      convertedOrders: totalOrdersCount,
      conversionRate: '0.0%',
    };

    const token = await generateFirebaseToken(profile.id, {
      role: 'AFFILIATE',
      phone: profile.phone,
      email: profile.email,
      fullName: profile.fullName,
      referralCode: generatedCode,
    });

    const bankDetails = (profile.bankDetails && typeof profile.bankDetails === 'object') ? profile.bankDetails : null;

    return res.status(200).json({
      success: true,
      message: 'Affiliate authentication successful! Welcome to the Partner Suite.',
      token,
      user: {
        id: profile.id,
        phone: profile.phone,
        email: profile.email,
        fullName: profile.fullName,
        role: 'AFFILIATE',
        avatarUrl: profile.avatarUrl,
        referralCode: generatedCode,
        kycStatus: kycStatus,
      },
      stats,
      payoutDetails: bankDetails,
    });
  } catch (error) {
    console.error('❌ Affiliate Login Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error during affiliate login',
      error: error.message,
    });
  }
};

/**
 * ==========================================
 * 4. CURRENT AUTHENTICATED USER (100% Database Driven)
 * ==========================================
 * GET /api/v1/auth/me
 */
export const getCurrentUser = async (req, res) => {
  try {
    const { id } = req.user;
    const candidateIds = id.startsWith('firebase_') ? [id, id.replace(/^firebase_/, '')] : [id];

    const profile = await prisma.profile.findFirst({
      where: {
        id: { in: candidateIds }
      },
      include: {
        wallet: true,
        kycApplications: {
          where: { type: 'affiliate' },
          orderBy: { createdAt: 'desc' },
          take: 1
        },
        _count: {
          select: {
            orders: true,
            wishlist: true,
            cart: true
          }
        }
      }
    });

    if (!profile) {
      const fallbackKycStatus = await resolveAffiliateKycStatus(prisma, null, {
        uid: req.user.id,
        email: req.user.email,
        phone: req.user.phone,
      });
      return res.status(200).json({
        success: true,
        user: {
          id: req.user.id,
          phone: req.user.phone,
          fullName: req.user.fullName,
          role: req.user.role || 'CUSTOMER',
          kycStatus: fallbackKycStatus,
        },
      });
    }

    const kycStatus = await resolveAffiliateKycStatus(prisma, profile, {
      uid: profile.id,
      email: req.user?.email || profile.email,
      phone: req.user?.phone || profile.phone,
    });
    const bankDetails = (profile.bankDetails && typeof profile.bankDetails === 'object') ? profile.bankDetails : {};

    return res.status(200).json({
      success: true,
      user: {
        id: profile.id,
        phone: profile.phone || '',
        email: profile.email || '',
        fullName: profile.fullName || 'MShoppy User',
        role: profile.role,
        avatarUrl: profile.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
        walletBalance: profile.wallet?.balance ?? 0.0,
        ordersCount: profile._count?.orders ?? 0,
        wishlistCount: profile._count?.wishlist ?? 0,
        cartCount: profile._count?.cart ?? 0,
        kycStatus: kycStatus,
        createdAt: profile.createdAt?.toISOString?.() || new Date().toISOString()
      },
      wallet: {
        balance: profile.wallet?.balance ?? 0.0,
        pendingAmount: profile.wallet?.pending ?? 0.0,
        upiId: bankDetails.upiId || '',
        bankLinked: Boolean(bankDetails.bankName && (bankDetails.accountLast4 || bankDetails.accountNumber)),
        bankName: bankDetails.bankName || '',
        accountLast4: bankDetails.accountLast4 || (bankDetails.accountNumber ? bankDetails.accountNumber.slice(-4) : ''),
      },
      stats: {
        totalCommission: profile.wallet?.balance ?? 0.0,
        pendingCommission: profile.wallet?.pending ?? 0.0,
        convertedOrders: profile._count?.orders ?? 0,
        kycStatus: kycStatus,
      },
      payoutDetails: bankDetails,
    });
  } catch (error) {
    console.error('❌ getCurrentUser Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve user profile',
      error: error.message,
    });
  }
};

/**
 * ==========================================
 * 5. AFFILIATE LIVE STATS (100% Database Driven)
 * ==========================================
 * GET /api/v1/auth/affiliate-stats
 */
export const getAffiliateStats = async (req, res) => {
  try {
    const userId = resolveTargetUserId(req, res, { queryKey: 'userId' });
    if (!userId) return;

    const candidateIds = userId.startsWith('firebase_') ? [userId, userId.replace(/^firebase_/, '')] : [userId];
    const profile = await prisma.profile.findFirst({
      where: {
        id: { in: candidateIds }
      },
      include: {
        wallet: {
          include: {
            transactions: {
              orderBy: { createdAt: 'desc' },
              take: 20
            }
          }
        },
        kycApplications: {
          where: { type: 'affiliate' },
          orderBy: { createdAt: 'desc' },
          take: 1
        },
        orders: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          include: {
            items: {
              include: {
                product: {
                  select: { id: true, title: true, images: true, price: true }
                }
              }
            }
          }
        },
        _count: {
          select: { orders: true }
        }
      }
    });

    if (!profile) {
      const kycStatus = await resolveAffiliateKycStatus(prisma, null, {
        uid: userId,
        email: req.user?.email,
        phone: req.user?.phone,
      });
      return res.status(200).json({
        success: true,
        stats: {
          totalCommission: 0,
          pendingCommission: 0,
          withdrawnAmount: 0,
          clicks: 0,
          convertedOrders: 0,
          totalReferredRevenue: 0,
          conversionRate: '0.0%',
          recentOrders: [],
          kycStatus,
          walletBalance: 0
        }
      });
    }

    const kycStatus = await resolveAffiliateKycStatus(prisma, profile, {
      uid: userId,
      email: req.user?.email || profile.email,
      phone: req.user?.phone || profile.phone,
    });
    const walletBalance = profile.wallet?.balance ?? 0.0;
    const pendingCommission = profile.wallet?.pending ?? 0.0;

    // Calculate total withdrawn from debit transactions
    const withdrawnAmount = (profile.wallet?.transactions || [])
      .filter(t => t.type === 'debit')
      .reduce((sum, t) => sum + t.amount, 0);

    // Calculate actual affiliate commission transactions (NOT personal refunds)
    const affiliateTransactions = (profile.wallet?.transactions || [])
      .filter(t => t.type === 'credit' && (/affiliate|commission|referral/i.test(t.description || '')));

    const affiliateCommission = affiliateTransactions.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

    const referrals = await prisma.referral.findMany({
      where: { referrerId: profile.id },
      orderBy: { createdAt: 'desc' },
      take: 20
    }).catch(() => []);

    const affiliateOrdersCount = Math.max(affiliateTransactions.length, (referrals?.length || 0));

    // Look up real referred order total revenue from DB
    const orderIds = affiliateTransactions.map(t => t.orderId).filter(Boolean);
    let referredRevenue = 0;
    let orderAmountMap = new Map();
    if (orderIds.length > 0) {
      const orders = await prisma.order.findMany({
        where: { id: { in: orderIds } },
        select: { id: true, totalAmount: true }
      });
      orderAmountMap = new Map(orders.map(o => [o.id, Number(o.totalAmount || 0)]));
      referredRevenue = orders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
    }

    const formattedReferrals = (referrals || []).map(r => ({
      id: r.id,
      title: `Referral Commission (${r.code})`,
      orderTotal: 0,
      commission: r.rewardAmount,
      status: 'CONFIRMED',
      createdAt: r.createdAt
    }));

    const formattedAffiliateTxns = affiliateTransactions.map(t => ({
      id: t.orderId || t.id,
      title: t.description || 'Affiliate Referral Commission',
      orderTotal: t.orderId ? (orderAmountMap.get(t.orderId) || 0) : 0,
      commission: t.amount,
      status: 'COMPLETED',
      createdAt: t.createdAt
    }));

    const combinedRecentOrders = [...formattedAffiliateTxns, ...formattedReferrals];
    const trackedClicks = 0;
    const conversionRate = trackedClicks > 0
      ? `${((affiliateOrdersCount / trackedClicks) * 100).toFixed(1)}%`
      : '0.0%';

    return res.status(200).json({
      success: true,
      stats: {
        totalCommission: affiliateCommission,
        pendingCommission: pendingCommission,
        withdrawnAmount: withdrawnAmount,
        clicks: trackedClicks,
        convertedOrders: affiliateOrdersCount,
        totalReferredRevenue: Number(referredRevenue || 0),
        conversionRate,
        recentOrders: combinedRecentOrders,
        kycStatus: kycStatus,
        walletBalance: walletBalance
      }
    });
  } catch (error) {
    console.error('❌ getAffiliateStats Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve live affiliate stats',
      error: error.message
    });
  }
};

/**
 * ==========================================
 * 6. UPDATE RESELLER PROFILE (100% Database Driven)
 * ==========================================
 * PUT /api/v1/auth/reseller-profile
 */
export const updateResellerProfile = async (req, res) => {
  try {
    const { id } = req.user;
    const { fullName, upiId, bankName, accountLast4 } = req.body;

    const bankDetails = {
      upiId: upiId || '',
      bankName: bankName || '',
      accountLast4: accountLast4 || ''
    };

    const updateData = { bankDetails };
    if (fullName) updateData.fullName = fullName;

    const profile = await prisma.profile.update({
      where: { id },
      data: updateData,
      include: {
        wallet: true
      }
    });

    return res.status(200).json({
      success: true,
      message: 'Reseller profile updated successfully in database',
      user: {
        id: profile.id,
        phone: profile.phone,
        fullName: profile.fullName,
        role: profile.role,
      },
      wallet: {
        balance: profile.wallet?.balance ?? 0.0,
        pendingAmount: profile.wallet?.pending ?? 0.0,
        upiId: bankDetails.upiId,
        bankName: bankDetails.bankName,
        accountLast4: bankDetails.accountLast4,
        bankLinked: Boolean(bankDetails.bankName && bankDetails.accountLast4)
      },
    });
  } catch (error) {
    console.error('❌ updateResellerProfile Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to update reseller profile',
      error: error.message,
    });
  }
};

/**
 * ==========================================
 * 7. UPDATE CUSTOMER PROFILE (100% Database Driven)
 * ==========================================
 * PUT /api/v1/auth/customer-profile
 */
export const updateCustomerProfile = async (req, res) => {
  try {
    const { id } = req.user;
    const { fullName, email, avatarUrl, phone } = req.body || {};
    if ((fullName !== undefined && (typeof fullName !== 'string' || !fullName.trim() || fullName.length > 120)) ||
        (email != null && typeof email !== 'string') || (phone != null && typeof phone !== 'string') ||
        (avatarUrl != null && (typeof avatarUrl !== 'string' || avatarUrl.length > 2048 || !/^https?:\/\//i.test(avatarUrl)))) {
      return res.status(400).json({ success: false, message: 'Invalid profile details' });
    }
    const existing = await prisma.profile.findUnique({ where: { id }, select: { email: true, phone: true } });
    if (!existing) return res.status(404).json({ success: false, message: 'Customer profile not found' });
    const cleanPhone = phone ? cleanPhoneNumber(phone) : '';
    if ((email && email.trim().toLowerCase() !== existing.email?.toLowerCase()) ||
        (phone && (!cleanPhone || cleanPhone !== cleanPhoneNumber(existing.phone)))) {
      return res.status(400).json({ success: false, message: 'Verify a new email or phone before changing your sign-in details.' });
    }

    const updateData = {};
    if (fullName) updateData.fullName = fullName.trim();
    if (avatarUrl) updateData.avatarUrl = avatarUrl;

    const profile = await prisma.profile.update({
      where: { id },
      data: updateData,
      include: {
        wallet: true,
        _count: {
          select: {
            orders: true,
            wishlist: true,
            cart: true
          }
        }
      }
    });

    return res.status(200).json({
      success: true,
      message: 'Customer profile updated successfully in database',
      user: {
        id: profile.id,
        phone: profile.phone || '',
        email: profile.email || '',
        fullName: profile.fullName || 'Valued Customer',
        role: profile.role,
        avatarUrl: profile.avatarUrl,
        walletBalance: profile.wallet?.balance ?? 0.0,
        ordersCount: profile._count?.orders ?? 0,
        wishlistCount: profile._count?.wishlist ?? 0,
        cartCount: profile._count?.cart ?? 0,
      },
    });
  } catch (error) {
    console.error('❌ updateCustomerProfile Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to update customer profile',
      error: error.message,
    });
  }
};

/**
 * ==========================================
 * 8. UPDATE AFFILIATE PROFILE (100% Database Driven)
 * ==========================================
 * PUT /api/v1/auth/affiliate-profile
 */
export const updateAffiliateProfile = async (req, res) => {
  try {
    const { id } = req.user;
    const { fullName, referralCode, upiId, bankName, accountNumber } = req.body;

    const bankDetails = {
      upiId: upiId || '',
      bankName: bankName || '',
      accountNumber: accountNumber || '',
      accountLast4: accountNumber ? accountNumber.slice(-4) : ''
    };

    const updateData = { bankDetails };
    if (fullName) updateData.fullName = fullName;

    const profile = await prisma.profile.update({
      where: { id },
      data: updateData,
      include: {
        wallet: true,
        kycApplications: {
          where: { type: 'affiliate' },
          orderBy: { createdAt: 'desc' },
          take: 1
        },
        _count: { select: { orders: true } }
      }
    });

    const kycStatus = await resolveAffiliateKycStatus(prisma, profile, {
      uid: profile.id,
      email: profile.email,
      phone: profile.phone,
    });

    return res.status(200).json({
      success: true,
      message: 'Affiliate partner profile updated successfully in database',
      user: {
        id: profile.id,
        phone: profile.phone,
        email: profile.email,
        fullName: profile.fullName,
        role: 'AFFILIATE',
        referralCode: referralCode || `MSHOPPY${profile.id.slice(-4)}`,
        kycStatus: kycStatus
      },
      stats: {
        totalCommission: profile.wallet?.balance ?? 0.0,
        pendingCommission: profile.wallet?.pending ?? 0.0,
        convertedOrders: profile._count?.orders ?? 0,
      },
      payoutDetails: bankDetails
    });
  } catch (error) {
    console.error('❌ updateAffiliateProfile Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to update affiliate profile',
      error: error.message,
    });
  }
};

/**
 * ==========================================
 * 8B. PAYOUT & BANK SETTINGS (100% Database Driven)
 * ==========================================
 * GET /api/v1/auth/payout-settings
 * PUT /api/v1/auth/payout-settings
 */
export const getPayoutSettings = async (req, res) => {
  try {
    const userId = resolveTargetUserId(req, res, { queryKey: 'userId' });
    if (!userId) return;

    const candidateIds = userId.startsWith('firebase_') ? [userId, userId.replace(/^firebase_/, '')] : [userId];
    const profile = await prisma.profile.findFirst({
      where: {
        id: { in: candidateIds }
      },
      select: { bankDetails: true }
    });
    const bd = profile?.bankDetails && typeof profile.bankDetails === 'object' ? profile.bankDetails : {};
    return res.status(200).json({
      success: true,
      bankDetails: bd.bankDetails || (bd.bankName ? bd : null),
      upiList: Array.isArray(bd.upiList) ? bd.upiList : (bd.upiId ? [{ id: '1', upiId: bd.upiId, verified: true }] : [])
    });
  } catch (error) {
    console.error('getPayoutSettings error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const updatePayoutSettings = async (req, res) => {
  try {
    const userId = resolveTargetUserId(req, res, { bodyKey: 'userId' });
    if (!userId) return;

    const candidateIds = userId.startsWith('firebase_') ? [userId, userId.replace(/^firebase_/, '')] : [userId];
    const profile = await prisma.profile.findFirst({
      where: {
        id: { in: candidateIds }
      }
    });
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Profile not found' });
    }

    const currentBankDetails = (profile.bankDetails && typeof profile.bankDetails === 'object') ? profile.bankDetails : {};
    const updatedBankDetails = {
      ...currentBankDetails,
      ...(req.body.bankDetails ? { bankDetails: req.body.bankDetails, ...req.body.bankDetails } : {}),
      ...(req.body.upiList ? { upiList: req.body.upiList } : {}),
      ...(req.body.upiId ? { upiId: req.body.upiId } : {})
    };

    await prisma.profile.update({
      where: { id: profile.id },
      data: { bankDetails: updatedBankDetails }
    });

    // Also sync with latest affiliate KYC application documents if present
    try {
      const latestKyc = await prisma.kYCApplication.findFirst({
        where: { userId: profile.id, type: 'affiliate' },
        orderBy: { createdAt: 'desc' }
      });
      if (latestKyc) {
        const existingDocs = (latestKyc.documents && typeof latestKyc.documents === 'object') ? latestKyc.documents : {};
        const newBank = req.body.bankDetails || {};
        const updatedDocs = {
          ...existingDocs,
          bankName: newBank.bankName || existingDocs.bankName || '',
          accountNumber: newBank.accountNumber || existingDocs.accountNumber || '',
          accountHolderName: newBank.holderName || newBank.accountHolderName || existingDocs.accountHolderName || '',
          ifscCode: (newBank.ifscCode || newBank.ifsc || existingDocs.ifscCode || '').toUpperCase(),
          confirmAccountNumber: newBank.accountNumber || existingDocs.confirmAccountNumber || '',
          bank: {
            ...(existingDocs.bank || {}),
            bankName: newBank.bankName || existingDocs.bank?.bankName || '',
            accountNumber: newBank.accountNumber || existingDocs.bank?.accountNumber || '',
            holderName: newBank.holderName || existingDocs.bank?.holderName || '',
            ifsc: (newBank.ifscCode || newBank.ifsc || existingDocs.bank?.ifsc || '').toUpperCase(),
            upiId: req.body.upiId || existingDocs.bank?.upiId || ''
          }
        };
        await prisma.kYCApplication.update({
          where: { id: latestKyc.id },
          data: { documents: updatedDocs }
        });
      }
    } catch (syncKycErr) {
      console.warn('KYC bank details sync notice:', syncKycErr.message);
    }

    return res.status(200).json({
      success: true,
      message: 'Payout settings updated in database',
      bankDetails: updatedBankDetails.bankDetails || updatedBankDetails,
      upiList: updatedBankDetails.upiList || []
    });
  } catch (error) {
    console.error('updatePayoutSettings error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * ==========================================
 * 9. GOOGLE AUTHENTICATION (100% Database Driven)
 * ==========================================
 * POST /api/v1/auth/google
 */
export const googleAuth = async (req, res) => {
  try {
    const authCtx = await authenticateLoginToken(req, res);
    if (!authCtx) return;
    if (!ensureJwtSecretConfigured(res)) return;

    const { name, avatar } = req.body || {};
    const firebaseUid = authCtx.uid;
    const cleanEmail = authCtx.tokenEmail;

    if (!cleanEmail) {
      return res.status(400).json({
        success: false,
        message: 'Verified email is required in Firebase token',
      });
    }

    const googleInclude = {
      wallet: true,
      kycApplications: {
        where: { type: 'affiliate' },
        orderBy: { createdAt: 'desc' },
        take: 1
      },
      _count: {
        select: {
          orders: true,
          wishlist: true,
          cart: true
        }
      }
    };

    let profile = await resolveLoginProfileByVerifiedToken(prisma, authCtx, {
      include: googleInclude,
    });

    if (!profile) {
      const emailConflict = await prisma.profile.findFirst({
        where: { email: { equals: cleanEmail, mode: 'insensitive' } },
      });
      if (emailConflict) {
        return res.status(403).json({
          success: false,
          message: 'An account with this email already exists. Please sign in with a verified email.',
        });
      }

      profile = await prisma.profile.create({
        data: {
          id: firebaseUid,
          email: cleanEmail,
          fullName: name || authCtx.verified.name || cleanEmail.split('@')[0],
          avatarUrl: avatar || null,
          role: 'CUSTOMER',
          wallet: {
            create: {
              balance: 0.0,
              pending: 0.0
            }
          }
        },
        include: googleInclude
      });
    } else {
      if (!assertConsumerPortalEligible(res, profile, 'Google Sign-In')) return;

      // Ensure wallet exists in PostgreSQL
      if (!profile.wallet) {
        const wallet = await prisma.wallet.create({
          data: {
            userId: profile.id,
            balance: 0.0,
            pending: 0.0
          }
        }).catch(() => null);
        profile.wallet = wallet;
      }
    }

    const kycStatus = await resolveAffiliateKycStatus(prisma, profile, {
      uid: profile.id,
      email: cleanEmail || profile.email,
      phone: profile.phone,
    });

    const token = await generateFirebaseToken(profile.id, {
      role: profile.role,
      email: profile.email,
    });

    return res.status(200).json({
      success: true,
      message: `Google authentication successful as ${profile.role}!`,
      token,
      user: {
        id: profile.id,
        email: profile.email,
        fullName: profile.fullName,
        avatarUrl: profile.avatarUrl,
        role: profile.role,
        walletBalance: profile.wallet?.balance ?? 0.0,
        ordersCount: profile._count?.orders ?? 0,
        wishlistCount: profile._count?.wishlist ?? 0,
        cartCount: profile._count?.cart ?? 0,
        kycStatus: kycStatus,
      },
    });
  } catch (error) {
    console.error('❌ Google Auth Server Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error during Google authentication',
      error: error.message,
    });
  }
};
