import prisma from '../../config/prisma.js';
import { paymentGateway } from '../payment.controller.js';
import {
  normalizeSlug,
  computeWithdrawalCommission,
  computeQuotaSummary,
  verifyRazorpaySignature,
  round2,
} from '../../utils/dropshipperMonetization.util.js';

class HttpMonetizationError extends Error {
  constructor(statusCode, payload) {
    super(payload?.message || 'Request failed');
    this.name = 'HttpMonetizationError';
    this.statusCode = statusCode;
    this.payload = payload;
  }
}

function getAuthenticatedUserId(req) {
  return req.user?.id || req.user?.uid || req.user?.userId || null;
}

function getRazorpayKeyConfig() {
  const keyId = typeof process.env.RAZORPAY_KEY_ID === 'string' ? process.env.RAZORPAY_KEY_ID.trim() : '';
  const keySecret = typeof process.env.RAZORPAY_KEY_SECRET === 'string' ? process.env.RAZORPAY_KEY_SECRET.trim() : '';
  const isConfigured = Boolean(
    keyId &&
      keySecret &&
      keyId !== 'your_razorpay_key_id' &&
      keySecret !== 'your_razorpay_key_secret'
  );
  return { keyId, keySecret, isConfigured };
}

async function getGlobalCommissionPct(client = prisma) {
  const config = await client.platformSettingsConfig.findUnique({ where: { id: 'default' } });
  const raw = Number(config?.dropshipperWithdrawalCommissionPct ?? 5);
  return Number.isFinite(raw) ? raw : 5;
}

async function getActiveSubscriptionForUser(client, userId, now = new Date()) {
  return client.dropshipperSubscription.findFirst({
    where: {
      userId,
      status: 'ACTIVE',
      endAt: { gt: now },
    },
    include: {
      topUps: true,
      plan: true,
    },
    orderBy: { endAt: 'desc' },
  });
}

function handlePrismaUniqueConflict(error, res, message) {
  if (error?.code === 'P2002') {
    return res.status(409).json({
      success: false,
      code: 'DUPLICATE_CONFLICT',
      message,
    });
  }
  return null;
}

// ============================================================================
// 1. ACTIVE PLANS & TOP-UP PACKS CATALOG
// ============================================================================

export const listActivePlansAndTopUps = async (req, res) => {
  try {
    const [plans, topUps, globalCommissionPct] = await Promise.all([
      prisma.dropshipperPlan.findMany({
        where: { isActive: true },
        orderBy: [{ displayOrder: 'asc' }, { price: 'asc' }],
      }),
      prisma.dropshipperTopUpPack.findMany({
        where: { isActive: true },
        orderBy: [{ displayOrder: 'asc' }, { price: 'asc' }],
      }),
      getGlobalCommissionPct(),
    ]);

    return res.status(200).json({
      success: true,
      plans,
      topUps,
      globalCommissionPct,
    });
  } catch (error) {
    console.error('Error listing active dropshipper plans:', error);
    return res.status(500).json({ success: false, message: 'Failed to load plans catalog', error: error.message });
  }
};

// ============================================================================
// 2. PLAN CHECKOUT & ACTIVATION
// ============================================================================

export const createPlanOrder = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const { planId } = req.body || {};
    if (!planId || typeof planId !== 'string') {
      return res.status(400).json({ success: false, message: 'planId is required' });
    }

    const plan = await prisma.dropshipperPlan.findUnique({ where: { id: planId.trim() } });
    if (!plan || !plan.isActive) {
      return res.status(404).json({ success: false, message: 'Selected plan is unavailable' });
    }

    // Free plan: direct activation without Razorpay
    if (Number(plan.price) === 0) {
      const now = new Date();
      const endAt = new Date(now.getTime() + plan.durationDays * 24 * 60 * 60 * 1000);
      const paymentRef = `FREE_${userId.slice(0, 12)}_${Date.now()}`;

      const shop = await prisma.dropshipperShop.findUnique({ where: { userId } });

      const subscription = await prisma.dropshipperSubscription.create({
        data: {
          userId,
          shopId: shop?.id || null,
          planId: plan.id,
          status: 'ACTIVE',
          planNameSnapshot: plan.name,
          amountPaid: 0,
          maxProductsSnapshot: plan.maxProducts,
          commissionPctSnapshot: plan.withdrawalCommissionPct,
          startAt: now,
          endAt,
          paymentRef,
        },
        include: { topUps: true, plan: true },
      });

      return res.status(200).json({
        success: true,
        isFreeActivation: true,
        message: `${plan.name} plan activated successfully!`,
        subscription,
      });
    }

    const rzp = paymentGateway.getRazorpayClient();
    const { keyId, isConfigured } = getRazorpayKeyConfig();
    if (!rzp || !isConfigured) {
      return res.status(400).json({
        success: false,
        code: 'RAZORPAY_NOT_CONFIGURED',
        message: 'Razorpay payment keys (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) must be configured to purchase paid plans.',
      });
    }

    const amountPaise = Math.round(Number(plan.price) * 100);
    const receipt = `dplan_${plan.id.slice(0, 8)}_${Date.now()}`;
    const order = await rzp.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt,
      notes: {
        purpose: 'DROPSHIPPER_PLAN',
        planId: plan.id,
        userId,
      },
    });

    return res.status(200).json({
      success: true,
      isFreeActivation: false,
      keyId,
      orderId: order.id,
      amount: order.amount,
      amountInr: plan.price,
      currency: order.currency,
      plan: {
        id: plan.id,
        name: plan.name,
        price: plan.price,
        billingCycle: plan.billingCycle,
        durationDays: plan.durationDays,
        maxProducts: plan.maxProducts,
        withdrawalCommissionPct: plan.withdrawalCommissionPct,
      },
    });
  } catch (error) {
    console.error('Error creating dropshipper plan order:', error);
    return res.status(500).json({ success: false, message: 'Failed to create plan order', error: error.message });
  }
};

export const verifyAndActivatePlan = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const { planId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body || {};
    if (!planId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return res.status(400).json({
        success: false,
        message: 'planId, razorpayOrderId, razorpayPaymentId, and razorpaySignature are required',
      });
    }

    const { keySecret, isConfigured } = getRazorpayKeyConfig();
    if (!isConfigured) {
      return res.status(400).json({
        success: false,
        code: 'RAZORPAY_NOT_CONFIGURED',
        message: 'Razorpay payment keys must be configured to verify paid plan orders.',
      });
    }

    const isValid = verifyRazorpaySignature({
      orderId: razorpayOrderId,
      paymentId: razorpayPaymentId,
      signature: razorpaySignature,
      keySecret,
    });
    if (!isValid) {
      return res.status(400).json({ success: false, code: 'INVALID_SIGNATURE', message: 'Invalid Razorpay payment signature' });
    }

    const plan = await prisma.dropshipperPlan.findUnique({ where: { id: String(planId).trim() } });
    if (!plan || !plan.isActive) {
      return res.status(404).json({ success: false, message: 'Selected plan not found or inactive' });
    }

    // Check replay explicitly before insert (unique constraint also guards race)
    const duplicate = await prisma.dropshipperSubscription.findFirst({
      where: {
        OR: [
          { paymentRef: String(razorpayPaymentId).trim() },
          { razorpayOrderId: String(razorpayOrderId).trim() },
        ],
      },
    });
    if (duplicate) {
      return res.status(409).json({
        success: false,
        code: 'PAYMENT_ALREADY_USED',
        message: 'This payment reference has already been used to activate a subscription.',
      });
    }

    const now = new Date();
    const endAt = new Date(now.getTime() + plan.durationDays * 24 * 60 * 60 * 1000);
    const shop = await prisma.dropshipperShop.findUnique({ where: { userId } });

    const subscription = await prisma.dropshipperSubscription.create({
      data: {
        userId,
        shopId: shop?.id || null,
        planId: plan.id,
        status: 'ACTIVE',
        planNameSnapshot: plan.name,
        amountPaid: round2(plan.price),
        maxProductsSnapshot: plan.maxProducts,
        commissionPctSnapshot: plan.withdrawalCommissionPct,
        startAt: now,
        endAt,
        paymentRef: String(razorpayPaymentId).trim(),
        razorpayOrderId: String(razorpayOrderId).trim(),
      },
      include: { topUps: true, plan: true },
    });

    return res.status(200).json({
      success: true,
      message: `${plan.name} plan activated successfully!`,
      subscription,
    });
  } catch (error) {
    const conflict = handlePrismaUniqueConflict(
      error,
      res,
      'This payment reference has already been used to activate a subscription.'
    );
    if (conflict) return conflict;
    console.error('Error verifying dropshipper plan payment:', error);
    return res.status(500).json({ success: false, message: 'Failed to activate plan', error: error.message });
  }
};

// ============================================================================
// 3. TOP-UP PACK CHECKOUT & ACTIVATION
// ============================================================================

export const createTopUpOrder = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const { topUpPackId } = req.body || {};
    if (!topUpPackId || typeof topUpPackId !== 'string') {
      return res.status(400).json({ success: false, message: 'topUpPackId is required' });
    }

    const activeSub = await getActiveSubscriptionForUser(prisma, userId);
    if (!activeSub) {
      return res.status(403).json({
        success: false,
        code: 'PLAN_REQUIRED',
        message: 'An active, non-expired subscription is required before buying product quota top-ups.',
      });
    }

    const pack = await prisma.dropshipperTopUpPack.findUnique({ where: { id: topUpPackId.trim() } });
    if (!pack || !pack.isActive) {
      return res.status(404).json({ success: false, message: 'Selected top-up pack is unavailable' });
    }

    if (Number(pack.price) === 0) {
      const paymentRef = `FREE_TOPUP_${userId.slice(0, 10)}_${Date.now()}`;
      const purchase = await prisma.dropshipperTopUpPurchase.create({
        data: {
          subscriptionId: activeSub.id,
          topUpPackId: pack.id,
          userId,
          extraProductsSnapshot: pack.extraProducts,
          amountPaid: 0,
          paymentRef,
        },
      });
      return res.status(200).json({
        success: true,
        isFreeActivation: true,
        message: `+${pack.extraProducts} product slots added!`,
        purchase,
      });
    }

    const rzp = paymentGateway.getRazorpayClient();
    const { keyId, isConfigured } = getRazorpayKeyConfig();
    if (!rzp || !isConfigured) {
      return res.status(400).json({
        success: false,
        code: 'RAZORPAY_NOT_CONFIGURED',
        message: 'Razorpay payment keys (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) must be configured to purchase top-up packs.',
      });
    }

    const order = await rzp.orders.create({
      amount: Math.round(Number(pack.price) * 100),
      currency: 'INR',
      receipt: `dtop_${pack.id.slice(0, 8)}_${Date.now()}`,
      notes: {
        purpose: 'DROPSHIPPER_TOPUP',
        topUpPackId: pack.id,
        subscriptionId: activeSub.id,
        userId,
      },
    });

    return res.status(200).json({
      success: true,
      isFreeActivation: false,
      keyId,
      orderId: order.id,
      amount: order.amount,
      amountInr: pack.price,
      currency: order.currency,
      pack: {
        id: pack.id,
        name: pack.name,
        extraProducts: pack.extraProducts,
        price: pack.price,
      },
    });
  } catch (error) {
    console.error('Error creating top-up order:', error);
    return res.status(500).json({ success: false, message: 'Failed to create top-up order', error: error.message });
  }
};

export const verifyAndActivateTopUp = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const { topUpPackId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body || {};
    if (!topUpPackId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return res.status(400).json({
        success: false,
        message: 'topUpPackId, razorpayOrderId, razorpayPaymentId, and razorpaySignature are required',
      });
    }

    const { keySecret, isConfigured } = getRazorpayKeyConfig();
    if (!isConfigured) {
      return res.status(400).json({
        success: false,
        code: 'RAZORPAY_NOT_CONFIGURED',
        message: 'Razorpay payment keys must be configured to verify top-up payments.',
      });
    }

    const isValid = verifyRazorpaySignature({
      orderId: razorpayOrderId,
      paymentId: razorpayPaymentId,
      signature: razorpaySignature,
      keySecret,
    });
    if (!isValid) {
      return res.status(400).json({ success: false, code: 'INVALID_SIGNATURE', message: 'Invalid Razorpay payment signature' });
    }

    const activeSub = await getActiveSubscriptionForUser(prisma, userId);
    if (!activeSub) {
      return res.status(403).json({
        success: false,
        code: 'PLAN_EXPIRED',
        message: 'An active, non-expired subscription is required to apply this top-up pack.',
      });
    }

    const pack = await prisma.dropshipperTopUpPack.findUnique({ where: { id: String(topUpPackId).trim() } });
    if (!pack || !pack.isActive) {
      return res.status(404).json({ success: false, message: 'Top-up pack not found or inactive' });
    }

    const duplicate = await prisma.dropshipperTopUpPurchase.findFirst({
      where: {
        OR: [
          { paymentRef: String(razorpayPaymentId).trim() },
          { razorpayOrderId: String(razorpayOrderId).trim() },
        ],
      },
    });
    if (duplicate) {
      return res.status(409).json({
        success: false,
        code: 'PAYMENT_ALREADY_USED',
        message: 'This payment reference has already been used.',
      });
    }

    const purchase = await prisma.dropshipperTopUpPurchase.create({
      data: {
        subscriptionId: activeSub.id,
        topUpPackId: pack.id,
        userId,
        extraProductsSnapshot: pack.extraProducts,
        amountPaid: round2(pack.price),
        paymentRef: String(razorpayPaymentId).trim(),
        razorpayOrderId: String(razorpayOrderId).trim(),
      },
    });

    return res.status(200).json({
      success: true,
      message: `+${pack.extraProducts} product slots added to your active plan!`,
      purchase,
    });
  } catch (error) {
    const conflict = handlePrismaUniqueConflict(
      error,
      res,
      'This payment reference has already been used.'
    );
    if (conflict) return conflict;
    console.error('Error verifying top-up payment:', error);
    return res.status(500).json({ success: false, message: 'Failed to activate top-up pack', error: error.message });
  }
};

// ============================================================================
// 4. HOSTED SHOP PROFILE
// ============================================================================

export const getMyShop = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const now = new Date();
    const [shop, activeSubscription, latestSubscription, globalDefaultPct] = await Promise.all([
      prisma.dropshipperShop.findUnique({ where: { userId } }),
      getActiveSubscriptionForUser(prisma, userId, now),
      prisma.dropshipperSubscription.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        include: { topUps: true, plan: true },
      }),
      getGlobalCommissionPct(),
    ]);

    const usedCount = shop
      ? await prisma.dropshipperShopProduct.count({ where: { shopId: shop.id } })
      : 0;

    const quota = computeQuotaSummary({
      activeSubscription: activeSubscription || latestSubscription,
      topUps: (activeSubscription || latestSubscription)?.topUps || [],
      usedCount,
      now,
    });

    const commission = computeWithdrawalCommission({
      grossAmount: 100,
      activeSubscription,
      globalDefaultPct,
      now,
    });

    return res.status(200).json({
      success: true,
      shop,
      activeSubscription,
      latestSubscription,
      quota,
      commissionPct: commission.commissionPct,
      commissionSource: commission.source,
      globalDefaultPct,
    });
  } catch (error) {
    console.error('Error loading dropshipper shop:', error);
    return res.status(500).json({ success: false, message: 'Failed to load shop profile', error: error.message });
  }
};

export const createMyShop = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const activeSub = await getActiveSubscriptionForUser(prisma, userId);
    if (!activeSub) {
      return res.status(403).json({
        success: false,
        code: 'PLAN_REQUIRED',
        message: 'An active subscription plan is required to create your hosted shop.',
      });
    }

    const existingShop = await prisma.dropshipperShop.findUnique({ where: { userId } });
    if (existingShop) {
      return res.status(409).json({
        success: false,
        code: 'SHOP_EXISTS',
        message: 'You already have a hosted shop. Use update instead.',
      });
    }

    const { shopName, slug: rawSlug, description, logoUrl, bannerUrl } = req.body || {};
    const cleanName = typeof shopName === 'string' ? shopName.trim() : '';
    if (!cleanName) {
      return res.status(400).json({ success: false, message: 'shopName is required' });
    }

    const slug = normalizeSlug(rawSlug || cleanName);
    if (!slug || slug.length < 3) {
      return res.status(400).json({
        success: false,
        message: 'Shop URL slug must contain at least 3 alphanumeric characters.',
      });
    }

    const slugTaken = await prisma.dropshipperShop.findUnique({ where: { slug } });
    if (slugTaken) {
      return res.status(409).json({
        success: false,
        code: 'SLUG_TAKEN',
        message: `The shop URL "/shop/${slug}" is already taken. Please pick another slug.`,
      });
    }

    const shop = await prisma.$transaction(async (tx) => {
      const created = await tx.dropshipperShop.create({
        data: {
          userId,
          shopName: cleanName,
          slug,
          description: typeof description === 'string' && description.trim() ? description.trim() : null,
          logoUrl: typeof logoUrl === 'string' && logoUrl.trim() ? logoUrl.trim() : null,
          bannerUrl: typeof bannerUrl === 'string' && bannerUrl.trim() ? bannerUrl.trim() : null,
          status: 'ACTIVE',
        },
      });

      await tx.dropshipperSubscription.update({
        where: { id: activeSub.id },
        data: { shopId: created.id },
      });

      return created;
    });

    return res.status(201).json({
      success: true,
      message: 'Hosted shop created successfully!',
      shop,
    });
  } catch (error) {
    const conflict = handlePrismaUniqueConflict(error, res, 'That shop slug or profile already exists.');
    if (conflict) return conflict;
    console.error('Error creating dropshipper shop:', error);
    return res.status(500).json({ success: false, message: 'Failed to create hosted shop', error: error.message });
  }
};

export const updateMyShop = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const shop = await prisma.dropshipperShop.findUnique({ where: { userId } });
    if (!shop) {
      return res.status(404).json({ success: false, message: 'Hosted shop not found. Create one first.' });
    }

    const data = {};
    const body = req.body || {};

    if (body.shopName !== undefined) {
      const cleanName = typeof body.shopName === 'string' ? body.shopName.trim() : '';
      if (!cleanName) return res.status(400).json({ success: false, message: 'shopName cannot be empty' });
      data.shopName = cleanName;
    }

    if (body.description !== undefined) {
      data.description = typeof body.description === 'string' && body.description.trim() ? body.description.trim() : null;
    }

    if (body.logoUrl !== undefined) {
      data.logoUrl = typeof body.logoUrl === 'string' && body.logoUrl.trim() ? body.logoUrl.trim() : null;
    }

    if (body.bannerUrl !== undefined) {
      data.bannerUrl = typeof body.bannerUrl === 'string' && body.bannerUrl.trim() ? body.bannerUrl.trim() : null;
    }

    if (body.status !== undefined) {
      if (shop.status === 'SUSPENDED') {
        return res.status(403).json({ success: false, message: 'Suspended shops can only be reactivated by an Admin.' });
      }
      const nextStatus = String(body.status).toUpperCase();
      if (nextStatus !== 'ACTIVE' && nextStatus !== 'PAUSED') {
        return res.status(400).json({ success: false, message: 'status must be ACTIVE or PAUSED' });
      }
      data.status = nextStatus;
    }

    const updated = await prisma.dropshipperShop.update({
      where: { id: shop.id },
      data,
    });

    return res.status(200).json({
      success: true,
      message: 'Shop updated successfully',
      shop: updated,
    });
  } catch (error) {
    console.error('Error updating dropshipper shop:', error);
    return res.status(500).json({ success: false, message: 'Failed to update shop', error: error.message });
  }
};

// ============================================================================
// 5. SHOP PRODUCTS (WITH ATOMIC QUOTA ENFORCEMENT)
// ============================================================================

export const listShopProducts = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const shop = await prisma.dropshipperShop.findUnique({ where: { userId } });
    if (!shop) {
      return res.status(200).json({ success: true, products: [], quota: computeQuotaSummary({}) });
    }

    const now = new Date();
    const [activeSub, items] = await Promise.all([
      getActiveSubscriptionForUser(prisma, userId, now),
      prisma.dropshipperShopProduct.findMany({
        where: { shopId: shop.id },
        orderBy: { createdAt: 'desc' },
        include: {
          product: {
            select: {
              id: true,
              title: true,
              price: true,
              originalPrice: true,
              images: true,
              category: true,
              stock: true,
              isActive: true,
            },
          },
        },
      }),
    ]);

    const products = items.map((item) => ({
      ...item,
      wholesalePrice: Number(item.product?.price || 0),
      margin: round2(Number(item.sellingPrice || 0) - Number(item.product?.price || 0)),
    }));

    const quota = computeQuotaSummary({
      activeSubscription: activeSub,
      topUps: activeSub?.topUps || [],
      usedCount: items.length,
      now,
    });

    return res.status(200).json({ success: true, products, quota });
  } catch (error) {
    console.error('Error listing shop products:', error);
    return res.status(500).json({ success: false, message: 'Failed to load shop products', error: error.message });
  }
};

export const addShopProduct = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const { productId, sellingPrice, isActive = true } = req.body || {};
    if (!productId || typeof productId !== 'string') {
      return res.status(400).json({ success: false, message: 'productId is required' });
    }

    const parsedSellingPrice = Number(sellingPrice);
    if (!Number.isFinite(parsedSellingPrice) || parsedSellingPrice <= 0) {
      return res.status(400).json({ success: false, message: 'sellingPrice must be a positive number' });
    }

    const result = await prisma.$transaction(async (tx) => {
      const shop = await tx.dropshipperShop.findUnique({ where: { userId } });
      if (!shop) {
        throw new HttpMonetizationError(404, {
          success: false,
          code: 'SHOP_NOT_FOUND',
          message: 'Please create your hosted shop before adding products.',
        });
      }

      const now = new Date();
      const activeSub = await getActiveSubscriptionForUser(tx, userId, now);
      if (!activeSub) {
        throw new HttpMonetizationError(403, {
          success: false,
          code: 'PLAN_EXPIRED',
          message: 'Your subscription plan is inactive or expired. Please renew to add products.',
        });
      }

      const product = await tx.product.findUnique({
        where: { id: productId.trim() },
        select: { id: true, title: true, price: true, isActive: true, images: true, category: true, stock: true },
      });
      if (!product || product.isActive === false) {
        throw new HttpMonetizationError(404, {
          success: false,
          message: 'Wholesale catalog product not found or inactive.',
        });
      }

      if (parsedSellingPrice < Number(product.price)) {
        throw new HttpMonetizationError(400, {
          success: false,
          code: 'PRICE_BELOW_WHOLESALE',
          message: `Selling price (₹${parsedSellingPrice}) must be at least the wholesale price (₹${product.price}).`,
        });
      }

      const usedCount = await tx.dropshipperShopProduct.count({ where: { shopId: shop.id } });
      const quota = computeQuotaSummary({
        activeSubscription: activeSub,
        topUps: activeSub.topUps || [],
        usedCount,
        now,
      });

      if (usedCount >= quota.totalQuota) {
        throw new HttpMonetizationError(403, {
          success: false,
          code: 'QUOTA_EXCEEDED',
          message: `Product quota reached (${usedCount}/${quota.totalQuota}). Buy a top-up pack or upgrade your plan to add more products.`,
          used: usedCount,
          quota: quota.totalQuota,
        });
      }

      const created = await tx.dropshipperShopProduct.create({
        data: {
          shopId: shop.id,
          productId: product.id,
          sellingPrice: round2(parsedSellingPrice),
          isActive: Boolean(isActive),
        },
        include: {
          product: {
            select: {
              id: true,
              title: true,
              price: true,
              originalPrice: true,
              images: true,
              category: true,
              stock: true,
            },
          },
        },
      });

      return {
        item: created,
        quota: { ...quota, used: usedCount + 1, remaining: Math.max(0, quota.totalQuota - (usedCount + 1)) },
      };
    });

    return res.status(201).json({
      success: true,
      message: 'Product added to your hosted shop!',
      data: result.item,
      quota: result.quota,
    });
  } catch (error) {
    if (error instanceof HttpMonetizationError) {
      return res.status(error.statusCode).json(error.payload);
    }
    const conflict = handlePrismaUniqueConflict(
      error,
      res,
      'This product is already listed in your hosted shop.'
    );
    if (conflict) return conflict;
    console.error('Error adding shop product:', error);
    return res.status(500).json({ success: false, message: 'Failed to add product to shop', error: error.message });
  }
};

export const updateShopProduct = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const { id } = req.params;
    const existing = await prisma.dropshipperShopProduct.findUnique({
      where: { id },
      include: { shop: true, product: { select: { price: true } } },
    });

    if (!existing || existing.shop?.userId !== userId) {
      return res.status(404).json({ success: false, message: 'Shop product listing not found' });
    }

    const data = {};
    const body = req.body || {};

    if (body.sellingPrice !== undefined) {
      const parsedPrice = Number(body.sellingPrice);
      if (!Number.isFinite(parsedPrice) || parsedPrice < Number(existing.product?.price || 0)) {
        return res.status(400).json({
          success: false,
          code: 'PRICE_BELOW_WHOLESALE',
          message: `Selling price must be at least the wholesale price (₹${existing.product?.price || 0}).`,
        });
      }
      data.sellingPrice = round2(parsedPrice);
    }

    if (body.isActive !== undefined) {
      data.isActive = Boolean(body.isActive);
    }

    const updated = await prisma.dropshipperShopProduct.update({
      where: { id },
      data,
      include: {
        product: {
          select: { id: true, title: true, price: true, originalPrice: true, images: true, category: true, stock: true },
        },
      },
    });

    return res.status(200).json({
      success: true,
      message: 'Shop product updated successfully',
      data: updated,
    });
  } catch (error) {
    console.error('Error updating shop product:', error);
    return res.status(500).json({ success: false, message: 'Failed to update shop product', error: error.message });
  }
};

export const deleteShopProduct = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const { id } = req.params;
    const existing = await prisma.dropshipperShopProduct.findUnique({
      where: { id },
      include: { shop: true },
    });

    if (!existing || existing.shop?.userId !== userId) {
      return res.status(404).json({ success: false, message: 'Shop product listing not found' });
    }

    await prisma.dropshipperShopProduct.delete({ where: { id } });

    return res.status(200).json({
      success: true,
      message: 'Product removed from shop. Quota slot is now free.',
    });
  } catch (error) {
    console.error('Error deleting shop product:', error);
    return res.status(500).json({ success: false, message: 'Failed to remove shop product', error: error.message });
  }
};

// ============================================================================
// 6. PUBLIC STOREFRONT (UNAUTHENTICATED)
// ============================================================================

export const getPublicShopBySlug = async (req, res) => {
  try {
    const slug = normalizeSlug(req.params.slug || '');
    if (!slug) {
      return res.status(404).json({ success: false, code: 'SHOP_NOT_FOUND', message: 'Shop not found' });
    }

    const shop = await prisma.dropshipperShop.findUnique({
      where: { slug },
      select: {
        id: true,
        userId: true,
        shopName: true,
        slug: true,
        description: true,
        logoUrl: true,
        bannerUrl: true,
        status: true,
      },
    });

    if (!shop) {
      return res.status(404).json({ success: false, code: 'SHOP_NOT_FOUND', message: 'Hosted shop not found' });
    }

    const activeSub = await getActiveSubscriptionForUser(prisma, shop.userId);
    if (shop.status !== 'ACTIVE' || !activeSub) {
      return res.status(403).json({
        success: false,
        code: 'SHOP_UNAVAILABLE',
        message: 'Store Temporarily Unavailable',
        shop: {
          shopName: shop.shopName,
          slug: shop.slug,
          logoUrl: shop.logoUrl,
        },
      });
    }

    const listings = await prisma.dropshipperShopProduct.findMany({
      where: { shopId: shop.id, isActive: true },
      orderBy: { createdAt: 'desc' },
      include: {
        product: {
          select: {
            id: true,
            title: true,
            description: true,
            images: true,
            category: true,
            stock: true,
            isActive: true,
            originalPrice: true,
            rating: true,
            reviewsCount: true,
          },
        },
      },
    });

    const products = listings
      .filter((l) => l.product && l.product.isActive !== false)
      .map((l) => ({
        listingId: l.id,
        productId: l.product.id,
        title: l.product.title,
        description: l.product.description,
        images: l.product.images,
        category: l.product.category,
        stock: l.product.stock,
        price: l.sellingPrice,
        originalPrice: l.product.originalPrice && l.product.originalPrice > l.sellingPrice
          ? l.product.originalPrice
          : null,
        rating: l.product.rating,
        reviewsCount: l.product.reviewsCount,
      }));

    return res.status(200).json({
      success: true,
      shop: {
        id: shop.id,
        shopName: shop.shopName,
        slug: shop.slug,
        description: shop.description,
        logoUrl: shop.logoUrl,
        bannerUrl: shop.bannerUrl,
      },
      products,
    });
  } catch (error) {
    console.error('Error loading public shop storefront:', error);
    return res.status(500).json({ success: false, message: 'Failed to load storefront', error: error.message });
  }
};

// ============================================================================
// 7. WITHDRAWAL COMMISSION PREVIEW
// ============================================================================

export const getWithdrawalCommissionPreview = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const amount = Number(req.query.amount ?? 0);
    if (!Number.isFinite(amount) || amount < 0) {
      return res.status(400).json({ success: false, message: 'amount must be a valid non-negative number' });
    }

    const now = new Date();
    const [activeSubscription, globalDefaultPct] = await Promise.all([
      getActiveSubscriptionForUser(prisma, userId, now),
      getGlobalCommissionPct(),
    ]);

    const breakdown = computeWithdrawalCommission({
      grossAmount: amount,
      activeSubscription,
      globalDefaultPct,
      now,
    });

    return res.status(200).json({
      success: true,
      ...breakdown,
    });
  } catch (error) {
    console.error('Error computing withdrawal commission preview:', error);
    return res.status(500).json({ success: false, message: 'Failed to compute commission preview', error: error.message });
  }
};
