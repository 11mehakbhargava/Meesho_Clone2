import prisma from '../../config/prisma.js';
import {
  signOptionalServerToken,
  authenticateLoginToken,
  resolveLoginProfileByVerifiedToken,
} from '../../utils/tokenVerifier.util.js';
import { resolveAffiliateKycStatus } from '../../utils/affiliateKyc.util.js';

const AFFILIATE_PROFILE_INCLUDE = {
  wallet: true,
  kycApplications: {
    where: { type: 'affiliate' },
    orderBy: { createdAt: 'desc' },
    take: 1
  },
  _count: { select: { orders: true } }
};

const ALLOWED_AFFILIATE_ROLES = new Set(['CUSTOMER', 'RESELLER']);

function assertAffiliateEligibleProfile(res, profile) {
  if (profile.isDeleted === true || profile.isActive === false) {
    res.status(403).json({ error: 'Account deactivated. Please contact customer support.' });
    return false;
  }
  const roleUpper = String(profile.role || '').toUpperCase();
  if (!ALLOWED_AFFILIATE_ROLES.has(roleUpper)) {
    res.status(403).json({ error: `Access Denied: ${roleUpper} accounts cannot sign in to Affiliate Portal.` });
    return false;
  }
  return true;
}

// 1. REGISTER AFFILIATE PARTNER (100% PostgreSQL DB Driven)
export const registerAffiliate = async (req, res) => {
  try {
    const authCtx = await authenticateLoginToken(req, res);
    if (!authCtx) return;

    const { fullName, referralCode } = req.body || {};
    const firebaseUid = authCtx.uid;
    const cleanEmail = authCtx.tokenEmail;

    if (!cleanEmail) {
      return res.status(400).json({ error: "Verified email is required in authentication token" });
    }

    const partnerCode = referralCode || `AFF-${cleanEmail.split('@')[0].toUpperCase().slice(0, 5)}${Math.floor(100 + Math.random() * 900)}`;

    let profile = await resolveLoginProfileByVerifiedToken(prisma, authCtx, {
      include: AFFILIATE_PROFILE_INCLUDE,
    });

    if (!profile) {
      const emailConflict = await prisma.profile.findFirst({
        where: { email: { equals: cleanEmail, mode: 'insensitive' } },
      });
      if (emailConflict) {
        return res.status(400).json({ error: "An account with this email already exists. Please login." });
      }

      profile = await prisma.profile.create({
        data: {
          id: firebaseUid,
          email: cleanEmail,
          role: "CUSTOMER", // Stored as customer base profile in Postgres enum
          fullName: fullName || "Affiliate Partner",
          storeName: partnerCode,
          wallet: {
            create: {
              balance: 0.0,
              pending: 0.0
            }
          }
        },
        include: AFFILIATE_PROFILE_INCLUDE
      });
    } else if (!assertAffiliateEligibleProfile(res, profile)) {
      return;
    }

    if (!profile.storeName) {
      await prisma.profile.update({
        where: { id: profile.id },
        data: { storeName: partnerCode }
      }).catch(() => {});
    }

    const kycStatus = await resolveAffiliateKycStatus(prisma, profile, {
      uid: profile.id,
      email: cleanEmail || profile.email,
      phone: profile.phone,
    });

    const stats = {
      totalEarnings: profile.wallet?.balance ?? 0.0,
      pendingPayout: profile.wallet?.pending ?? 0.0,
      clicks: 0,
      conversions: profile._count?.orders ?? 0
    };

    const affiliateUser = {
      id: profile.id,
      email: profile.email,
      fullName: profile.fullName,
      phone: profile.phone,
      avatarUrl: profile.avatarUrl,
      role: "AFFILIATE",
      referralCode: partnerCode,
      kycStatus: kycStatus,
      tier: profile.tier || "Silver Tier",
      stats,
    };

    const token = signOptionalServerToken({
      uid: profile.id,
      sub: profile.id,
      email: profile.email || undefined,
      role: 'AFFILIATE',
      referralCode: partnerCode,
    });

    return res.status(201).json({ 
      success: true, 
      message: 'Affiliate Partner Registered Successfully in PostgreSQL database', 
      ...(token ? { token } : {}),
      user: affiliateUser,
      stats,
    });

  } catch (error) {
    console.error("Register Affiliate Error:", error);
    return res.status(500).json({ error: error.message });
  }
};

// 2. LOGIN AFFILIATE PARTNER (100% PostgreSQL DB Driven)
export const loginAffiliate = async (req, res) => {
  try {
    const authCtx = await authenticateLoginToken(req, res);
    if (!authCtx) return;

    const firebaseUid = authCtx.uid;
    let profile = await resolveLoginProfileByVerifiedToken(prisma, authCtx, {
      include: AFFILIATE_PROFILE_INCLUDE,
    });

    if (!profile) {
      const cleanEmail = authCtx.tokenEmail;
      if (!cleanEmail) {
        return res.status(400).json({ error: "Verified email is required in authentication token" });
      }

      const emailConflict = await prisma.profile.findFirst({
        where: { email: { equals: cleanEmail, mode: 'insensitive' } },
      });
      if (emailConflict) {
        return res.status(403).json({
          error: "Email address is already registered to another account. Please verify your email or login with that account."
        });
      }

      // Auto-provision in PostgreSQL if user exists in Firebase but not in DB yet
      profile = await prisma.profile.create({
        data: {
          id: firebaseUid,
          email: cleanEmail,
          role: "CUSTOMER",
          fullName: cleanEmail.split('@')[0] || "Affiliate Partner",
          storeName: `AFF-${cleanEmail.split('@')[0].toUpperCase().slice(0, 5)}${firebaseUid.slice(-3)}`,
          wallet: {
            create: {
              balance: 0.0,
              pending: 0.0
            }
          }
        },
        include: AFFILIATE_PROFILE_INCLUDE
      });
    }

    if (!assertAffiliateEligibleProfile(res, profile)) {
      return;
    }

    const cleanEmail = (profile.email || authCtx.tokenEmail || '').toLowerCase().trim();

    const kycStatus = await resolveAffiliateKycStatus(prisma, profile, {
      uid: profile.id,
      email: cleanEmail || profile.email,
      phone: profile.phone,
    });
    const partnerCode = profile.storeName || `AFF-${cleanEmail.split('@')[0].toUpperCase().slice(0, 5)}${profile.id.slice(-3)}`;
    if (!profile.storeName) {
      await prisma.profile.update({
        where: { id: profile.id },
        data: { storeName: partnerCode }
      }).catch(() => {});
    }

    const stats = {
      totalEarnings: profile.wallet?.balance ?? 0.0,
      pendingPayout: profile.wallet?.pending ?? 0.0,
      clicks: 0,
      conversions: profile._count?.orders ?? 0
    };

    const affiliateUser = {
      id: profile.id,
      email: profile.email,
      fullName: profile.fullName,
      phone: profile.phone,
      avatarUrl: profile.avatarUrl,
      role: "AFFILIATE",
      referralCode: partnerCode,
      kycStatus: kycStatus,
      tier: profile.tier || "Silver Tier",
      stats,
    };

    const token = signOptionalServerToken({
      uid: profile.id,
      sub: profile.id,
      email: profile.email || undefined,
      role: 'AFFILIATE',
      referralCode: partnerCode,
    });

    return res.status(200).json({ 
      success: true, 
      message: 'Affiliate Login Success from PostgreSQL database', 
      ...(token ? { token } : {}),
      user: affiliateUser,
      stats,
    });

  } catch (error) {
    console.error("Login Affiliate Error:", error);
    return res.status(500).json({ error: error.message });
  }
};
