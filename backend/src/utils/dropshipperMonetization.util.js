import crypto from 'crypto';

/**
 * Convert a shop name or raw string into a safe lowercase kebab-case slug.
 * Strips invalid characters, collapses repeated hyphens, and trims edges.
 */
export function normalizeSlug(input) {
  if (typeof input !== 'string') return '';
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s_-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

/**
 * Round a numeric value to 2 decimal places safely.
 */
export function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

/**
 * Compute effective withdrawal commission for a dropshipper.
 * Hierarchy:
 *   1. Active, non-expired subscription with non-null `commissionPctSnapshot` -> PLAN_OVERRIDE
 *   2. Platform `globalDefaultPct` (default 5%) -> GLOBAL_DEFAULT
 * Clamps/validates percentage into [0, 50].
 */
export function computeWithdrawalCommission({
  grossAmount,
  activeSubscription = null,
  globalDefaultPct = 5,
  now = new Date(),
} = {}) {
  const gross = round2(Number(grossAmount));
  if (!Number.isFinite(gross) || gross < 0) {
    throw new Error('Gross withdrawal amount must be a non-negative finite number');
  }

  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const hasActiveSub =
    activeSubscription &&
    activeSubscription.status === 'ACTIVE' &&
    activeSubscription.endAt &&
    new Date(activeSubscription.endAt).getTime() > nowMs;

  const hasPlanOverride =
    hasActiveSub &&
    activeSubscription.commissionPctSnapshot !== null &&
    activeSubscription.commissionPctSnapshot !== undefined;

  const rawPct = hasPlanOverride
    ? Number(activeSubscription.commissionPctSnapshot)
    : Number(globalDefaultPct ?? 5);

  if (!Number.isFinite(rawPct)) {
    throw new Error('Commission percentage must be a valid finite number');
  }

  const commissionPct = round2(Math.min(50, Math.max(0, rawPct)));
  const commissionAmount = round2((gross * commissionPct) / 100);
  const netPayoutAmount = round2(Math.max(0, gross - commissionAmount));

  return {
    grossAmount: gross,
    commissionPct,
    commissionAmount,
    netPayoutAmount,
    source: hasPlanOverride ? 'PLAN_OVERRIDE' : 'GLOBAL_DEFAULT',
    planName: hasPlanOverride ? activeSubscription.planNameSnapshot || null : null,
  };
}

/**
 * Compute hosted shop product quota summary from active subscription, top-up purchases, and current count.
 */
export function computeQuotaSummary({
  activeSubscription = null,
  topUps = [],
  usedCount = 0,
  now = new Date(),
} = {}) {
  const used = Math.max(0, Math.floor(Number(usedCount) || 0));
  if (!activeSubscription) {
    return {
      hasActivePlan: false,
      isExpired: false,
      baseQuota: 0,
      topUpQuota: 0,
      totalQuota: 0,
      used,
      remaining: 0,
    };
  }

  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const endMs = activeSubscription.endAt ? new Date(activeSubscription.endAt).getTime() : 0;
  const isExpired = activeSubscription.status !== 'ACTIVE' || endMs <= nowMs;
  const hasActivePlan = !isExpired;

  const baseQuota = Math.max(0, Math.floor(Number(activeSubscription.maxProductsSnapshot) || 0));
  const topUpQuota = (Array.isArray(topUps) ? topUps : []).reduce(
    (sum, item) => sum + Math.max(0, Math.floor(Number(item?.extraProductsSnapshot) || 0)),
    0
  );
  const totalQuota = hasActivePlan ? baseQuota + topUpQuota : 0;
  const remaining = hasActivePlan ? Math.max(0, totalQuota - used) : 0;

  return {
    hasActivePlan,
    isExpired,
    baseQuota,
    topUpQuota,
    totalQuota,
    used,
    remaining,
  };
}

/**
 * Verify Razorpay HMAC-SHA256 payment signature using constant-time comparison.
 */
export function verifyRazorpaySignature({ orderId, paymentId, signature, keySecret }) {
  if (
    typeof orderId !== 'string' ||
    typeof paymentId !== 'string' ||
    typeof signature !== 'string' ||
    typeof keySecret !== 'string' ||
    !orderId.trim() ||
    !paymentId.trim() ||
    !signature.trim() ||
    !keySecret.trim()
  ) {
    return false;
  }

  const expectedHex = crypto
    .createHmac('sha256', keySecret.trim())
    .update(`${orderId.trim()}|${paymentId.trim()}`)
    .digest('hex');

  const normalizedIncoming = signature.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalizedIncoming)) {
    return false;
  }

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = Buffer.from(normalizedIncoming, 'hex');
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}
