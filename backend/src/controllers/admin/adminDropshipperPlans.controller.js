import prisma from '../../config/prisma.js';
import { logAdminAction } from '../../utils/auditLogger.js';

function parseFiniteNonNegative(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return NaN;
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : NaN;
}

function parsePositiveInt(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return NaN;
  const num = Number(value);
  return Number.isInteger(num) && num >= 1 ? num : NaN;
}

function parseOptionalCommissionPct(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'boolean') return NaN;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0 || num > 50) return NaN;
  return Math.round(num * 100) / 100;
}

async function safeAudit(req, { action, targetType, targetId, details }) {
  try {
    await logAdminAction({
      adminEmail: req.user?.email || 'admin@meesho.com',
      adminName: req.user?.fullName || req.user?.name || 'Admin',
      action,
      targetType,
      targetId,
      details,
      ipAddress: req.ip || '127.0.0.1',
    });
  } catch (err) {
    console.warn('Non-blocking audit log error:', err.message);
  }
}

// ============================================================================
// PLANS CRUD
// ============================================================================

export const listPlans = async (req, res) => {
  try {
    const now = new Date();
    const plans = await prisma.dropshipperPlan.findMany({
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }],
      include: {
        subscriptions: {
          select: { id: true, status: true, endAt: true },
        },
      },
    });

    const data = plans.map(({ subscriptions, ...plan }) => ({
      ...plan,
      totalSubscribers: subscriptions.length,
      activeSubscribers: subscriptions.filter(
        (s) => s.status === 'ACTIVE' && new Date(s.endAt) > now
      ).length,
    }));

    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error('Error listing dropshipper plans:', error);
    return res.status(500).json({ success: false, message: 'Failed to load dropshipper plans', error: error.message });
  }
};

export const createPlan = async (req, res) => {
  try {
    const {
      name,
      description,
      price,
      billingCycle = 'MONTHLY',
      durationDays,
      maxProducts,
      withdrawalCommissionPct,
      isActive = true,
      displayOrder = 1,
    } = req.body || {};

    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanName) {
      return res.status(400).json({ success: false, message: 'Plan name is required' });
    }

    const parsedPrice = parseFiniteNonNegative(price);
    if (Number.isNaN(parsedPrice)) {
      return res.status(400).json({ success: false, message: 'price must be a finite non-negative number' });
    }

    const cycle = String(billingCycle).toUpperCase();
    if (cycle !== 'MONTHLY' && cycle !== 'YEARLY') {
      return res.status(400).json({ success: false, message: 'billingCycle must be MONTHLY or YEARLY' });
    }

    const parsedDuration =
      durationDays !== undefined && durationDays !== null && durationDays !== ''
        ? parsePositiveInt(durationDays)
        : cycle === 'YEARLY'
        ? 365
        : 30;
    if (Number.isNaN(parsedDuration)) {
      return res.status(400).json({ success: false, message: 'durationDays must be an integer >= 1' });
    }

    const parsedMaxProducts = parsePositiveInt(maxProducts);
    if (Number.isNaN(parsedMaxProducts)) {
      return res.status(400).json({ success: false, message: 'maxProducts must be an integer >= 1' });
    }

    const parsedCommission = parseOptionalCommissionPct(withdrawalCommissionPct);
    if (Number.isNaN(parsedCommission)) {
      return res.status(400).json({
        success: false,
        message: 'withdrawalCommissionPct must be null/empty or a number between 0 and 50',
      });
    }

    const parsedOrder = Number.isInteger(Number(displayOrder)) && Number(displayOrder) >= 0 ? Number(displayOrder) : 1;

    const plan = await prisma.dropshipperPlan.create({
      data: {
        name: cleanName,
        description: typeof description === 'string' && description.trim() ? description.trim() : null,
        price: Math.round(parsedPrice * 100) / 100,
        billingCycle: cycle,
        durationDays: parsedDuration,
        maxProducts: parsedMaxProducts,
        withdrawalCommissionPct: parsedCommission,
        isActive: Boolean(isActive),
        displayOrder: parsedOrder,
      },
    });

    await safeAudit(req, {
      action: 'DROPSHIPPER_PLAN_CREATED',
      targetType: 'DROPSHIPPER_PLAN',
      targetId: plan.id,
      details: `Created plan "${plan.name}" (₹${plan.price}, ${plan.billingCycle}, ${plan.maxProducts} products, commission: ${plan.withdrawalCommissionPct ?? 'GLOBAL'}%)`,
    });

    return res.status(201).json({ success: true, data: plan, message: 'Plan created successfully' });
  } catch (error) {
    console.error('Error creating dropshipper plan:', error);
    return res.status(500).json({ success: false, message: 'Failed to create dropshipper plan', error: error.message });
  }
};

export const updatePlan = async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await prisma.dropshipperPlan.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Plan not found' });
    }

    const data = {};
    const body = req.body || {};

    if (body.name !== undefined) {
      const cleanName = typeof body.name === 'string' ? body.name.trim() : '';
      if (!cleanName) return res.status(400).json({ success: false, message: 'Plan name cannot be empty' });
      data.name = cleanName;
    }

    if (body.description !== undefined) {
      data.description = typeof body.description === 'string' && body.description.trim() ? body.description.trim() : null;
    }

    if (body.price !== undefined) {
      const parsedPrice = parseFiniteNonNegative(body.price);
      if (Number.isNaN(parsedPrice)) {
        return res.status(400).json({ success: false, message: 'price must be a finite non-negative number' });
      }
      data.price = Math.round(parsedPrice * 100) / 100;
    }

    if (body.billingCycle !== undefined) {
      const cycle = String(body.billingCycle).toUpperCase();
      if (cycle !== 'MONTHLY' && cycle !== 'YEARLY') {
        return res.status(400).json({ success: false, message: 'billingCycle must be MONTHLY or YEARLY' });
      }
      data.billingCycle = cycle;
    }

    if (body.durationDays !== undefined) {
      const parsedDuration = parsePositiveInt(body.durationDays);
      if (Number.isNaN(parsedDuration)) {
        return res.status(400).json({ success: false, message: 'durationDays must be an integer >= 1' });
      }
      data.durationDays = parsedDuration;
    }

    if (body.maxProducts !== undefined) {
      const parsedMaxProducts = parsePositiveInt(body.maxProducts);
      if (Number.isNaN(parsedMaxProducts)) {
        return res.status(400).json({ success: false, message: 'maxProducts must be an integer >= 1' });
      }
      data.maxProducts = parsedMaxProducts;
    }

    if (body.withdrawalCommissionPct !== undefined) {
      const parsedCommission = parseOptionalCommissionPct(body.withdrawalCommissionPct);
      if (Number.isNaN(parsedCommission)) {
        return res.status(400).json({
          success: false,
          message: 'withdrawalCommissionPct must be null/empty or a number between 0 and 50',
        });
      }
      data.withdrawalCommissionPct = parsedCommission;
    }

    if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);
    if (body.displayOrder !== undefined && Number.isInteger(Number(body.displayOrder)) && Number(body.displayOrder) >= 0) {
      data.displayOrder = Number(body.displayOrder);
    }

    const updated = await prisma.dropshipperPlan.update({ where: { id }, data });

    await safeAudit(req, {
      action: 'DROPSHIPPER_PLAN_UPDATED',
      targetType: 'DROPSHIPPER_PLAN',
      targetId: updated.id,
      details: `Updated plan "${updated.name}"`,
    });

    return res.status(200).json({ success: true, data: updated, message: 'Plan updated successfully' });
  } catch (error) {
    console.error('Error updating dropshipper plan:', error);
    return res.status(500).json({ success: false, message: 'Failed to update dropshipper plan', error: error.message });
  }
};

export const togglePlan = async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await prisma.dropshipperPlan.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Plan not found' });
    }

    const updated = await prisma.dropshipperPlan.update({
      where: { id },
      data: { isActive: !existing.isActive },
    });

    await safeAudit(req, {
      action: 'DROPSHIPPER_PLAN_TOGGLED',
      targetType: 'DROPSHIPPER_PLAN',
      targetId: updated.id,
      details: `Set plan "${updated.name}" isActive=${updated.isActive}`,
    });

    return res.status(200).json({ success: true, data: updated });
  } catch (error) {
    console.error('Error toggling dropshipper plan:', error);
    return res.status(500).json({ success: false, message: 'Failed to toggle plan status', error: error.message });
  }
};

export const deletePlan = async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await prisma.dropshipperPlan.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Plan not found' });
    }

    const activeCount = await prisma.dropshipperSubscription.count({
      where: {
        planId: id,
        status: 'ACTIVE',
        endAt: { gt: new Date() },
      },
    });

    if (activeCount > 0) {
      return res.status(409).json({
        success: false,
        code: 'PLAN_HAS_ACTIVE_SUBSCRIBERS',
        message: `Cannot delete "${existing.name}" because ${activeCount} active subscription(s) reference it. Deactivate the plan instead.`,
      });
    }

    const anyCount = await prisma.dropshipperSubscription.count({ where: { planId: id } });
    if (anyCount > 0) {
      return res.status(409).json({
        success: false,
        code: 'PLAN_HAS_HISTORY',
        message: `Cannot hard-delete "${existing.name}" because historical subscriptions reference it. Deactivate the plan instead.`,
      });
    }

    await prisma.dropshipperPlan.delete({ where: { id } });

    await safeAudit(req, {
      action: 'DROPSHIPPER_PLAN_DELETED',
      targetType: 'DROPSHIPPER_PLAN',
      targetId: id,
      details: `Deleted plan "${existing.name}"`,
    });

    return res.status(200).json({ success: true, message: 'Plan deleted successfully' });
  } catch (error) {
    console.error('Error deleting dropshipper plan:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete dropshipper plan', error: error.message });
  }
};

// ============================================================================
// TOP-UP PACKS CRUD
// ============================================================================

export const listTopUps = async (req, res) => {
  try {
    const packs = await prisma.dropshipperTopUpPack.findMany({
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }],
      include: {
        _count: { select: { purchases: true } },
      },
    });

    const data = packs.map(({ _count, ...pack }) => ({
      ...pack,
      purchaseCount: _count?.purchases || 0,
    }));

    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error('Error listing top-up packs:', error);
    return res.status(500).json({ success: false, message: 'Failed to load top-up packs', error: error.message });
  }
};

export const createTopUp = async (req, res) => {
  try {
    const { name, extraProducts, price, isActive = true, displayOrder = 1 } = req.body || {};

    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanName) {
      return res.status(400).json({ success: false, message: 'Top-up pack name is required' });
    }

    const parsedExtra = parsePositiveInt(extraProducts);
    if (Number.isNaN(parsedExtra)) {
      return res.status(400).json({ success: false, message: 'extraProducts must be an integer >= 1' });
    }

    const parsedPrice = parseFiniteNonNegative(price);
    if (Number.isNaN(parsedPrice)) {
      return res.status(400).json({ success: false, message: 'price must be a finite non-negative number' });
    }

    const parsedOrder = Number.isInteger(Number(displayOrder)) && Number(displayOrder) >= 0 ? Number(displayOrder) : 1;

    const pack = await prisma.dropshipperTopUpPack.create({
      data: {
        name: cleanName,
        extraProducts: parsedExtra,
        price: Math.round(parsedPrice * 100) / 100,
        isActive: Boolean(isActive),
        displayOrder: parsedOrder,
      },
    });

    await safeAudit(req, {
      action: 'DROPSHIPPER_TOPUP_CREATED',
      targetType: 'DROPSHIPPER_TOPUP_PACK',
      targetId: pack.id,
      details: `Created top-up pack "${pack.name}" (+${pack.extraProducts} products for ₹${pack.price})`,
    });

    return res.status(201).json({ success: true, data: pack, message: 'Top-up pack created successfully' });
  } catch (error) {
    console.error('Error creating top-up pack:', error);
    return res.status(500).json({ success: false, message: 'Failed to create top-up pack', error: error.message });
  }
};

export const updateTopUp = async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await prisma.dropshipperTopUpPack.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Top-up pack not found' });
    }

    const data = {};
    const body = req.body || {};

    if (body.name !== undefined) {
      const cleanName = typeof body.name === 'string' ? body.name.trim() : '';
      if (!cleanName) return res.status(400).json({ success: false, message: 'Top-up pack name cannot be empty' });
      data.name = cleanName;
    }

    if (body.extraProducts !== undefined) {
      const parsedExtra = parsePositiveInt(body.extraProducts);
      if (Number.isNaN(parsedExtra)) {
        return res.status(400).json({ success: false, message: 'extraProducts must be an integer >= 1' });
      }
      data.extraProducts = parsedExtra;
    }

    if (body.price !== undefined) {
      const parsedPrice = parseFiniteNonNegative(body.price);
      if (Number.isNaN(parsedPrice)) {
        return res.status(400).json({ success: false, message: 'price must be a finite non-negative number' });
      }
      data.price = Math.round(parsedPrice * 100) / 100;
    }

    if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);
    if (body.displayOrder !== undefined && Number.isInteger(Number(body.displayOrder)) && Number(body.displayOrder) >= 0) {
      data.displayOrder = Number(body.displayOrder);
    }

    const updated = await prisma.dropshipperTopUpPack.update({ where: { id }, data });

    await safeAudit(req, {
      action: 'DROPSHIPPER_TOPUP_UPDATED',
      targetType: 'DROPSHIPPER_TOPUP_PACK',
      targetId: updated.id,
      details: `Updated top-up pack "${updated.name}"`,
    });

    return res.status(200).json({ success: true, data: updated, message: 'Top-up pack updated successfully' });
  } catch (error) {
    console.error('Error updating top-up pack:', error);
    return res.status(500).json({ success: false, message: 'Failed to update top-up pack', error: error.message });
  }
};

export const toggleTopUp = async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await prisma.dropshipperTopUpPack.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Top-up pack not found' });
    }

    const updated = await prisma.dropshipperTopUpPack.update({
      where: { id },
      data: { isActive: !existing.isActive },
    });

    await safeAudit(req, {
      action: 'DROPSHIPPER_TOPUP_TOGGLED',
      targetType: 'DROPSHIPPER_TOPUP_PACK',
      targetId: updated.id,
      details: `Set top-up pack "${updated.name}" isActive=${updated.isActive}`,
    });

    return res.status(200).json({ success: true, data: updated });
  } catch (error) {
    console.error('Error toggling top-up pack:', error);
    return res.status(500).json({ success: false, message: 'Failed to toggle top-up pack', error: error.message });
  }
};

// ============================================================================
// GLOBAL WITHDRAWAL COMMISSION SETTINGS
// ============================================================================

export const getCommissionSettings = async (req, res) => {
  try {
    let config = await prisma.platformSettingsConfig.findUnique({ where: { id: 'default' } });
    if (!config) {
      config = await prisma.platformSettingsConfig.create({
        data: { id: 'default', dropshipperWithdrawalCommissionPct: 5 },
      });
    }
    return res.status(200).json({
      success: true,
      data: {
        dropshipperWithdrawalCommissionPct: config.dropshipperWithdrawalCommissionPct ?? 5,
        updatedBy: config.updatedBy,
        updatedAt: config.updatedAt,
      },
    });
  } catch (error) {
    console.error('Error reading commission settings:', error);
    return res.status(500).json({ success: false, message: 'Failed to read commission settings', error: error.message });
  }
};

export const updateCommissionSettings = async (req, res) => {
  try {
    const rawPct = req.body?.dropshipperWithdrawalCommissionPct;
    const pct = parseFiniteNonNegative(rawPct);
    if (Number.isNaN(pct) || pct > 50) {
      return res.status(400).json({
        success: false,
        message: 'dropshipperWithdrawalCommissionPct must be a number between 0 and 50',
      });
    }

    const rounded = Math.round(pct * 100) / 100;
    const updatedBy = req.user?.email || req.user?.fullName || 'Super Admin';

    const config = await prisma.platformSettingsConfig.upsert({
      where: { id: 'default' },
      update: { dropshipperWithdrawalCommissionPct: rounded, updatedBy },
      create: { id: 'default', dropshipperWithdrawalCommissionPct: rounded, updatedBy },
    });

    await safeAudit(req, {
      action: 'DROPSHIPPER_COMMISSION_UPDATED',
      targetType: 'PLATFORM_SETTINGS',
      targetId: 'default',
      details: `Set global dropshipperWithdrawalCommissionPct=${rounded}%`,
    });

    return res.status(200).json({
      success: true,
      message: `Global dropshipper withdrawal commission updated to ${rounded}%`,
      data: {
        dropshipperWithdrawalCommissionPct: config.dropshipperWithdrawalCommissionPct,
        updatedBy: config.updatedBy,
        updatedAt: config.updatedAt,
      },
    });
  } catch (error) {
    console.error('Error updating commission settings:', error);
    return res.status(500).json({ success: false, message: 'Failed to update commission settings', error: error.message });
  }
};

// ============================================================================
// REVENUE, SUBSCRIPTIONS & COMMISSION LEDGER
// ============================================================================

export const getRevenueOverview = async (req, res) => {
  try {
    const now = new Date();
    const [
      planSum,
      topUpSum,
      commissionSum,
      activeShops,
      activeSubscriptions,
      recentSubscriptions,
      recentLedger,
    ] = await Promise.all([
      prisma.dropshipperSubscription.aggregate({ _sum: { amountPaid: true } }),
      prisma.dropshipperTopUpPurchase.aggregate({ _sum: { amountPaid: true } }),
      prisma.platformCommissionLedger.aggregate({ _sum: { commissionAmount: true } }),
      prisma.dropshipperShop.count({ where: { status: 'ACTIVE' } }),
      prisma.dropshipperSubscription.count({ where: { status: 'ACTIVE', endAt: { gt: now } } }),
      prisma.dropshipperSubscription.findMany({
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: {
          user: { select: { id: true, fullName: true, email: true, phone: true } },
          shop: { select: { id: true, shopName: true, slug: true, status: true } },
          topUps: { select: { id: true, extraProductsSnapshot: true, amountPaid: true, createdAt: true } },
        },
      }),
      prisma.platformCommissionLedger.findMany({
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: {
          user: { select: { id: true, fullName: true, email: true } },
        },
      }),
    ]);

    const planRevenue = Math.round((Number(planSum._sum.amountPaid) || 0) * 100) / 100;
    const topUpRevenue = Math.round((Number(topUpSum._sum.amountPaid) || 0) * 100) / 100;
    const withdrawalCommissionRevenue = Math.round((Number(commissionSum._sum.commissionAmount) || 0) * 100) / 100;
    const totalRevenue = Math.round((planRevenue + topUpRevenue + withdrawalCommissionRevenue) * 100) / 100;

    return res.status(200).json({
      success: true,
      kpis: {
        planRevenue,
        topUpRevenue,
        withdrawalCommissionRevenue,
        totalRevenue,
        activeShops,
        activeSubscriptions,
      },
      recentSubscriptions,
      recentLedger,
    });
  } catch (error) {
    console.error('Error fetching dropshipper revenue overview:', error);
    return res.status(500).json({ success: false, message: 'Failed to load revenue overview', error: error.message });
  }
};
