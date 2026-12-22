import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import {
  normalizeSlug,
  computeWithdrawalCommission,
  computeQuotaSummary,
  verifyRazorpaySignature,
} from '../src/utils/dropshipperMonetization.util.js';

const FUTURE = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();
const PAST = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

test('normalizeSlug converts shop names to safe lowercase kebab-case', () => {
  assert.equal(normalizeSlug('  My Awesome!! Shop_2026  '), 'my-awesome-shop-2026');
  assert.equal(normalizeSlug('Fashion---Hub$$$'), 'fashion-hub');
  assert.equal(normalizeSlug(''), '');
  assert.equal(normalizeSlug(null), '');
});

test('computeWithdrawalCommission uses active plan override when present', () => {
  const result = computeWithdrawalCommission({
    grossAmount: 1000,
    activeSubscription: {
      status: 'ACTIVE',
      endAt: FUTURE,
      commissionPctSnapshot: 2.5,
      planNameSnapshot: 'Pro Plan',
    },
    globalDefaultPct: 7,
  });

  assert.equal(result.grossAmount, 1000);
  assert.equal(result.commissionPct, 2.5);
  assert.equal(result.commissionAmount, 25);
  assert.equal(result.netPayoutAmount, 975);
  assert.equal(result.source, 'PLAN_OVERRIDE');
  assert.equal(result.planName, 'Pro Plan');
});

test('computeWithdrawalCommission supports 0% plan override without falling back to global default', () => {
  const result = computeWithdrawalCommission({
    grossAmount: 1234.56,
    activeSubscription: {
      status: 'ACTIVE',
      endAt: FUTURE,
      commissionPctSnapshot: 0,
      planNameSnapshot: 'VIP Zero',
    },
    globalDefaultPct: 5,
  });

  assert.equal(result.commissionPct, 0);
  assert.equal(result.commissionAmount, 0);
  assert.equal(result.netPayoutAmount, 1234.56);
  assert.equal(result.source, 'PLAN_OVERRIDE');
});

test('computeWithdrawalCommission falls back to global default when plan is missing, null override, or expired', () => {
  const noPlan = computeWithdrawalCommission({ grossAmount: 500, activeSubscription: null, globalDefaultPct: 5 });
  assert.equal(noPlan.source, 'GLOBAL_DEFAULT');
  assert.equal(noPlan.commissionPct, 5);
  assert.equal(noPlan.commissionAmount, 25);
  assert.equal(noPlan.netPayoutAmount, 475);
  assert.equal(noPlan.planName, null);

  const nullOverride = computeWithdrawalCommission({
    grossAmount: 500,
    activeSubscription: { status: 'ACTIVE', endAt: FUTURE, commissionPctSnapshot: null, planNameSnapshot: 'Starter' },
    globalDefaultPct: 6,
  });
  assert.equal(nullOverride.source, 'GLOBAL_DEFAULT');
  assert.equal(nullOverride.commissionPct, 6);
  assert.equal(nullOverride.commissionAmount, 30);

  const expiredPlan = computeWithdrawalCommission({
    grossAmount: 500,
    activeSubscription: { status: 'ACTIVE', endAt: PAST, commissionPctSnapshot: 1, planNameSnapshot: 'Pro' },
    globalDefaultPct: 5,
  });
  assert.equal(expiredPlan.source, 'GLOBAL_DEFAULT');
  assert.equal(expiredPlan.commissionPct, 5);
  assert.equal(expiredPlan.commissionAmount, 25);
});

test('computeWithdrawalCommission clamps percentage to [0, 50] bounds and rounds to 2 decimals', () => {
  const high = computeWithdrawalCommission({ grossAmount: 100, activeSubscription: null, globalDefaultPct: 80 });
  assert.equal(high.commissionPct, 50);
  assert.equal(high.commissionAmount, 50);
  assert.equal(high.netPayoutAmount, 50);

  const low = computeWithdrawalCommission({ grossAmount: 100, activeSubscription: null, globalDefaultPct: -10 });
  assert.equal(low.commissionPct, 0);
  assert.equal(low.commissionAmount, 0);
  assert.equal(low.netPayoutAmount, 100);

  const fractional = computeWithdrawalCommission({ grossAmount: 333.33, activeSubscription: null, globalDefaultPct: 5 });
  assert.equal(fractional.commissionAmount, 16.67);
  assert.equal(fractional.netPayoutAmount, 316.66);
});

test('computeQuotaSummary calculates base + top-up quota, exceeded, and expired states', () => {
  const active = computeQuotaSummary({
    activeSubscription: { status: 'ACTIVE', endAt: FUTURE, maxProductsSnapshot: 50 },
    topUps: [{ extraProductsSnapshot: 25 }, { extraProductsSnapshot: 10 }],
    usedCount: 60,
  });
  assert.equal(active.hasActivePlan, true);
  assert.equal(active.isExpired, false);
  assert.equal(active.baseQuota, 50);
  assert.equal(active.topUpQuota, 35);
  assert.equal(active.totalQuota, 85);
  assert.equal(active.used, 60);
  assert.equal(active.remaining, 25);

  const exceeded = computeQuotaSummary({
    activeSubscription: { status: 'ACTIVE', endAt: FUTURE, maxProductsSnapshot: 10 },
    topUps: [],
    usedCount: 12,
  });
  assert.equal(exceeded.totalQuota, 10);
  assert.equal(exceeded.remaining, 0);

  const expired = computeQuotaSummary({
    activeSubscription: { status: 'ACTIVE', endAt: PAST, maxProductsSnapshot: 50 },
    topUps: [{ extraProductsSnapshot: 25 }],
    usedCount: 20,
  });
  assert.equal(expired.hasActivePlan, false);
  assert.equal(expired.isExpired, true);
  assert.equal(expired.totalQuota, 0);
  assert.equal(expired.remaining, 0);

  const none = computeQuotaSummary({ activeSubscription: null, usedCount: 0 });
  assert.equal(none.hasActivePlan, false);
  assert.equal(none.isExpired, false);
  assert.equal(none.totalQuota, 0);
});

test('verifyRazorpaySignature accepts valid HMAC-SHA256 signature and rejects invalid or tampered ones', () => {
  const orderId = 'order_test_123';
  const paymentId = 'pay_test_456';
  const keySecret = 'rzp_secret_xyz';
  const validSig = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  assert.equal(verifyRazorpaySignature({ orderId, paymentId, signature: validSig, keySecret }), true);
  assert.equal(verifyRazorpaySignature({ orderId, paymentId: 'pay_tampered', signature: validSig, keySecret }), false);
  assert.equal(verifyRazorpaySignature({ orderId, paymentId, signature: validSig, keySecret: 'wrong_secret' }), false);
  assert.equal(verifyRazorpaySignature({ orderId, paymentId, signature: 'not-a-hex-sig', keySecret }), false);
  assert.equal(verifyRazorpaySignature({ orderId: '', paymentId, signature: validSig, keySecret }), false);
});
