import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import AppBottomNav from '../../components/AppBottomNav';
import {
  getCart,
  getAddresses,
  getActiveCoupons,
  validateCoupon,
  clearCart,
  getProductById,
  getCustomerId
} from '../../services/ecommerceService';
import { resolveClientAuthToken } from '../../services/customerAuthService';
import { recordAffiliateOrder } from '../../services/affiliateAuthService';
import { addNotification } from '../../services/notificationService';
import { API_BASE, API_V1_BASE } from '../../config/apiConfig';
import { getAffiliateMarginFromParams } from '../../utils/affiliateLinkHelper';
import {
  buildShippingQuotePayload,
  computeCheckoutTotals,
  formatShippingLabel,
  normalizeQuoteResponse,
} from '../../utils/logisticsUiHelpers';

async function getCheckoutAuthHeaders(includeContentType = true) {
  const token = await resolveClientAuthToken();
  return {
    token,
    headers: {
      ...(includeContentType ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : { 'x-user-id': getCustomerId() }),
    },
  };
}

function getStoredCustomerEmail(addressEmail) {
  try {
    for (const key of ['mshoppy_customer_user', 'user', 'mshoppy_reseller_user', 'mshoppy_affiliate_user']) {
      const rawUser = localStorage.getItem(key);
      if (rawUser) {
        const u = JSON.parse(rawUser);
        if (u?.email && !u.email.endsWith('@customer.meesho')) {
          return u.email;
        }
      }
    }
  } catch {
    // ignore malformed localStorage user entry
  }
  return addressEmail || undefined;
}

export default function CheckoutPayment({ onNavigate, onBack }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const urlMode = searchParams.get('mode');
  const urlProductId = searchParams.get('productId');
  const urlSize = searchParams.get('size');
  const isBuyNow = (urlMode === 'buynow') || (typeof window !== 'undefined' && localStorage.getItem('mshoppy_checkout_mode') === 'buynow');

  const addressQuery = isBuyNow
    ? `?mode=buynow${urlProductId ? `&productId=${urlProductId}` : ''}${urlSize ? `&size=${encodeURIComponent(urlSize)}` : ''}`
    : '';

  const handleNav = (target) => {
    if (onNavigate) onNavigate(target);
    else navigate(target.startsWith('/') ? target : `/${target}`);
  };

  const [selectedPayment, setSelectedPayment] = useState('cod');
  const [platformSettings, setPlatformSettings] = useState({
    codEnabled: true
  });
  const [isReselling, setIsReselling] = useState(false);
  const [marginAmount, setMarginAmount] = useState(0);
  const [cartItems, setCartItems] = useState([]);
  const [address, setAddress] = useState(null);
  const [loading, setLoading] = useState(true);
  const [placingOrder, setPlacingOrder] = useState(false);
  const prepaidInFlight = useRef(null);
  const prepaidAttempt = useRef(null);
  const codInFlight = useRef(false);
  const [confirmedOrder, setConfirmedOrder] = useState(null);
  const [toastMessage, setToastMessage] = useState('');
  const [showToast, setShowToast] = useState(false);
  const [paymentError, setPaymentError] = useState('');

  // ── Live Server Shipping Quote States ──
  const [shippingQuote, setShippingQuote] = useState(() => normalizeQuoteResponse(null));
  const [shippingQuoteLoading, setShippingQuoteLoading] = useState(false);
  const [shippingQuoteError, setShippingQuoteError] = useState('');
  const [shippingQuoteRefreshKey, setShippingQuoteRefreshKey] = useState(0);

  // ── Real Coupon States (Non-dummy, validated against backend) ──
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState('');
  const [availableCoupons, setAvailableCoupons] = useState([]);
  const [showCouponModal, setShowCouponModal] = useState(false);

  // ── Cash on Delivery (COD) OTP Verification States ──
  const [showCodOtpModal, setShowCodOtpModal] = useState(false);
  const [codOtpInput, setCodOtpInput] = useState('');
  const [codOtpLoading, setCodOtpLoading] = useState(false);
  const [codOtpError, setCodOtpError] = useState('');
  const [codResendTimer, setCodResendTimer] = useState(0);
  const [codVerificationToken, setCodVerificationToken] = useState('');

  // Countdown timer for COD Resend OTP
  useEffect(() => {
    let interval = null;
    if (codResendTimer > 0) {
      interval = setInterval(() => {
        setCodResendTimer((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [codResendTimer]);

  const triggerToast = (msg) => {
    setToastMessage(msg);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 2500);
  };

  useEffect(() => {
    async function init() {
      try {
        // Fetch real-time public platform settings
        fetch(`${API_BASE}/settings/public`)
          .then((res) => res.json())
          .then((settingsRes) => {
            if (settingsRes?.success && settingsRes?.data) {
              setPlatformSettings(settingsRes.data);
              if (settingsRes.data.codEnabled === false) {
                setSelectedPayment('online');
              }
            }
          })
          .catch((err) => console.warn('Public settings fetch notice:', err));

        const { headers: authHeaders, token: initToken } = await getCheckoutAuthHeaders(false);

        const loadCartAuthed = async () => {
          if (initToken) {
            const res = await fetch(`${API_V1_BASE}/cart`, { headers: authHeaders });
            if (res.ok) return await res.json();
          }
          return await getCart();
        };

        const loadAddressesAuthed = async () => {
          if (initToken) {
            const res = await fetch(`${API_V1_BASE}/addresses`, { headers: authHeaders });
            if (res.ok) {
              const json = await res.json();
              return json?.data || [];
            }
          }
          return await getAddresses();
        };

        const [cartRes, addrsRes, coupsRes] = await Promise.all([
          loadCartAuthed().catch(() => getCart().catch(() => ({ items: [] }))),
          loadAddressesAuthed().catch(() => getAddresses().catch(() => [])),
          getActiveCoupons()
        ]);

        let items = [];

        if (isBuyNow) {
          // 1. Try to read from localStorage buynow item
          try {
            const buynow = JSON.parse(localStorage.getItem('mshoppy_buynow_item') || 'null');
            if (buynow && buynow.product) {
              items = [buynow];
            }
          } catch {
            // ignore corrupted buynow cache
          }

          // 2. Fallback to fetching product directly by ID from URL
          if (items.length === 0 && urlProductId) {
            try {
              const p = await getProductById(urlProductId);
              if (p) {
                const freshBuynow = {
                  id: 'buynow_' + p.id,
                  productId: p.id,
                  quantity: 1,
                  size: urlSize || '',
                  product: p
                };
                items = [freshBuynow];
                localStorage.setItem('mshoppy_buynow_item', JSON.stringify(freshBuynow));
                localStorage.setItem('mshoppy_checkout_mode', 'buynow');
              }
            } catch (err) {
              console.warn('Failed to fetch buy-now product by ID:', err);
            }
          }

          // Crucial: In Buy Now mode, we NEVER load cart items!
        } else {
          // Standard Cart Checkout mode: load all items from cart
          items = (cartRes?.items && cartRes.items.length > 0) ? cartRes.items : [];
        }

        setCartItems(items);

        if (coupsRes && coupsRes.length > 0) {
          setAvailableCoupons(coupsRes);
        }

        const savedCoupon = localStorage.getItem('mshoppy_applied_coupon');
        if (savedCoupon) {
          try {
            const parsed = JSON.parse(savedCoupon);
            if (parsed?.code) {
              setAppliedCoupon(parsed);
              const computedSubtotal = items.reduce((sum, it) => sum + ((it.product?.price || 0) * it.quantity), 0);
              if (computedSubtotal > 0) {
                validateCoupon(parsed.code, computedSubtotal).then(res => {
                  if (res?.success && res.data) {
                    setAppliedCoupon(res.data);
                  }
                }).catch(() => {});
              }
            }
          } catch {
            // ignore corrupted coupon cache
          }
        }

        let resolvedAddr = null;
        const storedAddr = localStorage.getItem('mshoppy_selected_address');
        if (storedAddr) {
          try {
            const parsed = JSON.parse(storedAddr);
            if (parsed && (parsed.name || parsed.details)) {
              resolvedAddr = parsed;
            }
          } catch {
            // ignore corrupted address cache
          }
        }

        if (!resolvedAddr && addrsRes && addrsRes.length > 0) {
          const def = addrsRes.find(a => a.isDefault) || addrsRes[0];
          resolvedAddr = {
            id: def.id,
            name: def.fullName,
            phone: def.phone,
            pincode: def.pincode,
            details: `${def.addressLine}, ${def.city}, ${def.state}`
          };
          localStorage.setItem('mshoppy_selected_address', JSON.stringify(resolvedAddr));
        }

        if (resolvedAddr) {
          setAddress(resolvedAddr);
        }
      } catch (e) {
        console.error('Error initializing checkout payment:', e);
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [isBuyNow, urlMode, urlProductId, urlSize]);

  // Dynamic Affiliate Margin Support (ONLY when coming from an explicit reseller share URL or in reselling mode)
  const urlMargin = getAffiliateMarginFromParams(searchParams);
  const affiliateMargin = urlMargin > 0 ? urlMargin : (isReselling ? Number(localStorage.getItem('mshoppy_affiliate_margin') || 0) : 0);

  const productSubtotal = cartItems.reduce((sum, it) => sum + ((it.product?.price || 0) * it.quantity), 0);
  const resellerMarginTotal = useMemo(() => {
    const itemBasedMargin = cartItems.reduce((sum, it) => {
      const itemMargin = it.affiliateMargin || (affiliateMargin > 0 ? affiliateMargin : 0);
      return sum + (Math.max(0, Number(itemMargin) || 0) * it.quantity);
    }, 0);
    const manualResellMargin = isReselling && affiliateMargin === 0 ? Math.max(0, Number(marginAmount) || 0) : 0;
    return Math.round((itemBasedMargin + manualResellMargin) * 100) / 100;
  }, [cartItems, affiliateMargin, isReselling, marginAmount]);

  const basePrice = productSubtotal + resellerMarginTotal;

  const couponDiscount = useMemo(() => {
    if (!appliedCoupon || productSubtotal <= 0) return 0;

    // Coupon eligibility & percentage evaluate strictly against catalogSubtotal (productSubtotal)
    const minOrder = Number(appliedCoupon.minOrder || 0);
    if (minOrder > 0 && productSubtotal < minOrder) {
      return 0;
    }

    // 1. Concrete discountAmount from API if available
    const explicitAmt = Number(appliedCoupon.discountAmount);
    if (!isNaN(explicitAmt) && explicitAmt > 0) {
      return Math.min(productSubtotal, explicitAmt);
    }

    // 2. Percentage based discount (e.g. 40% OFF Referral Welcome up to ₹100)
    const percent = Number(appliedCoupon.discountPercent || (appliedCoupon.type === 'PERCENT' ? appliedCoupon.value : 0));
    if (percent > 0) {
      const calculated = Math.round((productSubtotal * percent) / 100);
      const maxD = Number(appliedCoupon.maxDiscount || 0);
      const capped = maxD > 0 ? Math.min(calculated, maxD) : calculated;
      return Math.min(productSubtotal, capped);
    }

    // 3. Flat discount
    if ((appliedCoupon.type === 'FLAT' || appliedCoupon.type === 'FIXED') && appliedCoupon.value) {
      return Math.min(productSubtotal, Number(appliedCoupon.value));
    }

    return 0;
  }, [appliedCoupon, productSubtotal]);

  const finalAmount = useMemo(() => {
    const activeShippingFee = cartItems.length > 0 ? Number(shippingQuote?.shippingFee || 0) : 0;
    return computeCheckoutTotals({
      basePrice,
      catalogSubtotal: productSubtotal,
      couponDiscount,
      shippingFee: activeShippingFee,
    }).finalAmount;
  }, [cartItems.length, shippingQuote?.shippingFee, basePrice, productSubtotal, couponDiscount]);

  const deliveryPincode = String(address?.pincode || address?.pin || '').trim();
  const totalCartUnits = useMemo(
    () => cartItems.reduce((sum, item) => sum + Math.max(1, Number(item?.quantity || 1)), 0),
    [cartItems]
  );

  // Fetch authoritative server-side shipping quote whenever pincode, subtotal, or payment mode changes
  useEffect(() => {
    if (loading || cartItems.length === 0 || productSubtotal <= 0) {
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    async function fetchServerShippingQuote() {
      setShippingQuoteLoading(true);
      setShippingQuoteError('');
      try {
        const { headers } = await getCheckoutAuthHeaders(true);
        const quotePayload = buildShippingQuotePayload({
          address: { pincode: deliveryPincode },
          productSubtotal,
          cartItems: [{ quantity: totalCartUnits }],
          selectedPayment,
        });
        const res = await fetch(`${API_V1_BASE}/logistics/public/shipping-quote`, {
          method: 'POST',
          headers,
          body: JSON.stringify(quotePayload),
          signal: controller.signal,
        });
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.ok && json?.success && json?.data) {
          setShippingQuote(normalizeQuoteResponse(json));
        } else {
          setShippingQuote(normalizeQuoteResponse(null));
          setShippingQuoteError(json?.message || 'Live quote unavailable');
        }
      } catch (err) {
        if (cancelled || err?.name === 'AbortError') return;
        setShippingQuote(normalizeQuoteResponse(null));
        setShippingQuoteError('Live shipping quote unavailable');
      } finally {
        if (!cancelled) {
          setShippingQuoteLoading(false);
        }
      }
    }

    fetchServerShippingQuote();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    loading,
    cartItems.length,
    productSubtotal,
    totalCartUnits,
    deliveryPincode,
    selectedPayment,
    shippingQuoteRefreshKey,
  ]);

  const activeShippingFee = cartItems.length > 0 ? Number(shippingQuote?.shippingFee || 0) : 0;

  // ── Coupon Handler Functions (Strictly validates against backend) ──
  const handleApplyCoupon = async (codeOverride) => {
    const codeToTest = (codeOverride || couponInput || '').trim().toUpperCase();
    if (!codeToTest) {
      setCouponError('Please enter a coupon code');
      triggerToast('Please enter a coupon code');
      return;
    }
    setCouponLoading(true);
    setCouponError('');
    try {
      const res = await validateCoupon(codeToTest, productSubtotal);
      if (res?.success && res.data) {
        setAppliedCoupon(res.data);
        localStorage.setItem('mshoppy_applied_coupon', JSON.stringify(res.data));
        if (res.data.isReferralCode || (res.data.code && res.data.code.startsWith('MSHOPPY'))) {
          localStorage.setItem('mshoppy_referral_code', res.data.code);
        }
        setCouponInput('');
        setShowCouponModal(false);
        triggerToast(`🎉 Code "${res.data.code}" Applied! Saved ₹${res.data.discountAmount}`);
      } else {
        const errMsg = res?.message || 'Invalid or non-existent coupon code. Only generated codes are accepted.';
        setCouponError(errMsg);
        triggerToast(`⚠️ ${errMsg}`);
      }
    } catch {
      setCouponError('Failed to validate coupon code');
      triggerToast('Failed to validate coupon code');
    } finally {
      setCouponLoading(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponError('');
    localStorage.removeItem('mshoppy_applied_coupon');
    triggerToast('Coupon removed');
  };

  // Shared post-checkout cleanup after server order creation (verified COD or Razorpay-verified PAID)
  const finalizePlacedOrder = async (orderData) => {
    const referralCode = localStorage.getItem('mshoppy_referral_code');
    localStorage.removeItem('mshoppy_applied_coupon');
    const placedOrderId = orderData?.id || 'ORDER';
    const orderTotal = Number(orderData?.totalAmount ?? finalAmount);

    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const bc = new BroadcastChannel('mshoppy_order_events');
        bc.postMessage({
          type: 'ORDER_PLACED',
          orderId: placedOrderId,
          totalAmount: orderTotal,
          timestamp: Date.now()
        });
        bc.close();
      }
    } catch {
      // BroadcastChannel unavailable
    }

    if (referralCode) {
      const storedMargin = localStorage.getItem('mshoppy_affiliate_margin');
      recordAffiliateOrder({
        referralCode,
        orderTotal,
        marginAmount: storedMargin ? Number(storedMargin) : undefined,
        orderId: placedOrderId
      });
      localStorage.removeItem('mshoppy_referral_code');
      localStorage.removeItem('mshoppy_referral_timestamp');
      localStorage.removeItem('mshoppy_affiliate_margin');
    }

    addNotification({
      title: 'Order Confirmed! 🎉',
      message: `Your order #${placedOrderId} for ₹${orderTotal.toLocaleString('en-IN')} has been placed successfully.`,
      category: 'Orders',
      icon: 'local_shipping',
      iconBg: 'bg-indigo-50 text-indigo-600',
      actionPath: '/user-dashboard1?tab=orders',
      actionText: 'View Order Details',
      data: { orderId: placedOrderId, amount: orderTotal }
    });

    setCodVerificationToken('');
    setConfirmedOrder({ ...orderData, referralCode });
    if (isBuyNow) {
      localStorage.removeItem('mshoppy_buynow_item');
      localStorage.removeItem('mshoppy_checkout_mode');
    } else {
      try {
        await clearCart();
      } catch {
        localStorage.setItem('mshoppy_local_cart', '[]');
      }
      localStorage.removeItem('mshoppy_checkout_mode');
    }
  };

  // Legitimate Cash on Delivery order placement (strictly COD after OTP verification)
  const executeCodOrderPlacement = async (overrideCodToken = '') => {
    setPlacingOrder(true);
    setPaymentError('');
    try {
      const { token, headers } = await getCheckoutAuthHeaders(true);
      if (!token) {
        throw new Error('Please sign in to your account to place your order.');
      }

      const verifiedCodToken =
        typeof overrideCodToken === 'string' && overrideCodToken.trim()
          ? overrideCodToken.trim()
          : codVerificationToken;
      if (!verifiedCodToken) {
        throw new Error('Please verify Cash on Delivery OTP before placing your order.');
      }

      const referralCode = localStorage.getItem('mshoppy_referral_code');
      const userEmail = getStoredCustomerEmail(address?.email);

      const orderPayload = {
        items: cartItems.map(item => ({
          productId: item.productId,
          quantity: item.quantity,
          size: item.size || '',
          price: (item.product?.price || 0) + (affiliateMargin > 0 ? affiliateMargin : 0)
        })),
        shippingAddress: address,
        paymentMethod: 'COD',
        codVerificationToken: verifiedCodToken,
        totalAmount: finalAmount,
        couponCode: appliedCoupon?.code || undefined,
        referralCode: referralCode || undefined,
        marginAmount: resellerMarginTotal > 0 ? resellerMarginTotal : undefined,
        customerEmail: userEmail
      };

      const httpRes = await fetch(`${API_V1_BASE}/orders`, {
        method: 'POST',
        headers,
        body: JSON.stringify(orderPayload),
      });
      const res = await httpRes.json().catch(() => ({}));
      if (!httpRes.ok || !res?.success || !res?.data) {
        throw new Error(res?.message || res?.error || 'Failed to place COD order in database');
      }

      await finalizePlacedOrder(res.data);
    } catch (err) {
      console.error('Failed to place COD order:', err);
      const errMsg = err.message || 'Failed to place order. Please check item availability and try again.';
      setPaymentError(errMsg);
      triggerToast(errMsg);
    } finally {
      setPlacingOrder(false);
    }
  };

  // Helper to ensure Razorpay SDK script is ready
  const ensureRazorpayLoaded = () => {
    return new Promise((resolve) => {
      if (typeof window !== 'undefined' && window.Razorpay) {
        return resolve(true);
      }
      const existingScript = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
      if (existingScript) {
        existingScript.addEventListener('load', () => resolve(true));
        existingScript.addEventListener('error', () => resolve(false));
        setTimeout(() => resolve(!!window.Razorpay), 1000);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  // Official Razorpay Checkout Launcher (strictly server-verified; zero unverified fallbacks)
  const handleRazorpayPayment = async () => {
    if (prepaidInFlight.current || codInFlight.current) return;
    setPaymentError('');
    if (!Number.isFinite(finalAmount) || finalAmount <= 0) {
      const msg = 'Online payment requires a positive payable amount. Please choose COD or review your cart.';
      setPaymentError(msg);
      triggerToast(msg);
      return;
    }

    const submission = Symbol('prepaid');
    prepaidInFlight.current = submission;
    setPlacingOrder(true);
    let modalOpened = false;
    let verifying = false;
    const releasePayment = () => {
      if (prepaidInFlight.current !== submission) return;
      prepaidInFlight.current = null;
      setPlacingOrder(false);
    };
    try {
      const { token, headers } = await getCheckoutAuthHeaders(true);
      if (!token) throw new Error('Please sign in to complete online payment.');
      const targetCustomerEmail = getStoredCustomerEmail(address?.email);
      const checkoutItems = cartItems.map(item => ({
        productId: item.productId,
        quantity: item.quantity,
        size: item.size || '',
        affiliateMargin: Math.max(0, Number(item.affiliateMargin || affiliateMargin) || 0)
      }));
      const checkoutRequest = {
        items: checkoutItems,
        couponCode: appliedCoupon?.code || undefined,
        resellerMargin: resellerMarginTotal > 0 ? resellerMarginTotal : undefined,
        shippingAddress: address,
        referralCode: localStorage.getItem('mshoppy_referral_code') || undefined,
        orderPayload: { customerEmail: targetCustomerEmail },
        amount: finalAmount,
        currency: 'INR',
      };
      const requestBody = JSON.stringify(checkoutRequest);
      if (prepaidAttempt.current?.body !== requestBody) {
        const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(requestBody));
        const fingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
        let id = globalThis.crypto.randomUUID();
        try {
          const savedAttempt = JSON.parse(sessionStorage.getItem('mshoppy_prepaid_attempt') || 'null');
          if (savedAttempt?.fingerprint === fingerprint && typeof savedAttempt.id === 'string') id = savedAttempt.id;
          sessionStorage.setItem('mshoppy_prepaid_attempt', JSON.stringify({ fingerprint, id }));
        } catch {
          // The in-memory attempt still protects retries on this page.
        }
        prepaidAttempt.current = { body: requestBody, id };
      }

      // 1. Create authoritative Razorpay Order on backend
      const createOrderRes = await fetch(`${API_V1_BASE}/payment/razorpay/create-order`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ...checkoutRequest,
          checkoutAttemptId: prepaidAttempt.current.id,
          notes: {
            customerName: address?.name || 'Customer',
            customerPhone: address?.phone || '',
            pincode: address?.pincode || ''
          }
        })
      });
      const rzpRes = await createOrderRes.json().catch(() => ({}));

      if (!createOrderRes.ok || !rzpRes?.success || !rzpRes?.data?.orderId || !rzpRes?.data?.keyId) {
        const msg = rzpRes?.message || rzpRes?.error || 'Online payment gateway is currently unavailable. Please choose Cash on Delivery or try again.';
        setPaymentError(msg);
        triggerToast(msg);
        return;
      }

      const sdkLoaded = await ensureRazorpayLoaded();
      if (!sdkLoaded || !window.Razorpay) {
        const msg = 'Unable to load Razorpay checkout SDK. Please check your connection or use Cash on Delivery.';
        setPaymentError(msg);
        triggerToast(msg);
        return;
      }

      const { keyId, orderId, amount, currency = 'INR' } = rzpRes.data;

      // 2. Configure official Razorpay Checkout SDK options
      const options = {
        key: keyId,
        amount,
        currency,
        name: 'MShoppy Online Store',
        description: `Order Payment for ${cartItems.length} item(s)`,
        image: 'https://cdn-icons-png.flaticon.com/512/891/891462.png',
        order_id: orderId,
        prefill: {
          name: address?.name || 'Customer',
          contact: address?.phone || '',
          email: targetCustomerEmail || `${(address?.name || 'customer').toLowerCase().replace(/\s+/g, '')}@example.com`
        },
        theme: {
          color: '#FF3F6C'
        },
        handler: async function (response) {
          if (prepaidInFlight.current !== submission || verifying) return;
          verifying = true;
          setPlacingOrder(true);
          setPaymentError('');
          try {
            if (!response?.razorpay_payment_id || !response?.razorpay_signature) {
              const msg = 'Incomplete payment confirmation received from Razorpay. No order was placed.';
              setPaymentError(msg);
              triggerToast(msg);
              return;
            }

            const { token: verifyToken, headers: verifyHeaders } = await getCheckoutAuthHeaders(true);
            if (!verifyToken) {
              const msg = 'Session expired during checkout. Please sign in again.';
              setPaymentError(msg);
              triggerToast(msg);
              return;
            }

            const verifyHttpRes = await fetch(`${API_V1_BASE}/payment/razorpay/verify`, {
              method: 'POST',
              headers: verifyHeaders,
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id || orderId,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                orderPayload: {
                  items: checkoutItems,
                  shippingAddress: address,
                  couponCode: appliedCoupon?.code || undefined,
                  resellerMargin: resellerMarginTotal > 0 ? resellerMarginTotal : undefined,
                  referralCode: localStorage.getItem('mshoppy_referral_code') || undefined,
                  customerEmail: targetCustomerEmail
                }
              })
            });
            const verifyRes = await verifyHttpRes.json().catch(() => ({}));

            if (!verifyHttpRes.ok || !verifyRes?.success || !verifyRes?.data) {
              const msg = verifyRes?.message || verifyRes?.error || 'Payment verification failed. No order was placed.';
              setPaymentError(msg);
              triggerToast(msg);
              return;
            }

            await finalizePlacedOrder(verifyRes.data);
            prepaidAttempt.current = null;
            try { sessionStorage.removeItem('mshoppy_prepaid_attempt'); } catch { /* storage unavailable */ }
            triggerToast('🎉 Payment Verified & Order Placed Successfully!');
          } catch (err) {
            console.error('Payment verification error:', err);
            const msg = err?.message || 'Payment verification failed. No order was placed.';
            setPaymentError(msg);
            triggerToast(msg);
          } finally {
            releasePayment();
          }
        },
        modal: {
          ondismiss: function () {
            if (prepaidInFlight.current !== submission || verifying) return;
            releasePayment();
            triggerToast('Payment cancelled');
          }
        }
      };

      const rzpInstance = new window.Razorpay(options);
      rzpInstance.on('payment.failed', function (failRes) {
        if (prepaidInFlight.current !== submission || verifying) return;
        const msg = `Payment Failed: ${failRes?.error?.description || 'Transaction declined'}`;
        setPaymentError(msg);
        triggerToast(`❌ ${msg}`);
      });
      modalOpened = true;
      rzpInstance.open();
    } catch (err) {
      modalOpened = false;
      console.error('Razorpay flow error:', err);
      const msg = err?.message || 'Payment could not be initialized. Please try again.';
      setPaymentError(msg);
      triggerToast(msg);
    } finally {
      if (!modalOpened) releasePayment();
    }
  };

  const getCustomerContact = () => {
    let email = address?.email || null;
    let phone = address?.phone || null;
    try {
      for (const key of ['mshoppy_customer_user', 'user', 'mshoppy_reseller_user', 'mshoppy_affiliate_user']) {
        const raw = localStorage.getItem(key);
        if (raw) {
          const u = JSON.parse(raw);
          if (!email && u?.email && !u.email.endsWith('@customer.meesho')) email = u.email;
          if (!phone && u?.phone) phone = u.phone;
        }
      }
    } catch {
      // ignore localStorage parse error
    }
    return { email: email || 'customer@mshoppy.in', phone: phone || address?.phone || '', name: address?.name || 'Valued Customer' };
  };

  const handleInitiateCodOtp = async () => {
    if (codInFlight.current || prepaidInFlight.current) return;
    codInFlight.current = true;
    setPaymentError('');
    setCodOtpLoading(true);
    try {
      const { token, headers } = await getCheckoutAuthHeaders(true);
      if (!token) {
        const msg = 'Please sign in to your account to place a COD order.';
        setPaymentError(msg);
        triggerToast(msg);
        return;
      }
      const contact = getCustomerContact();
      setCodOtpError('');
      setCodOtpInput('');
      setCodVerificationToken('');
      setShowCodOtpModal(true);
      const httpRes = await fetch(`${API_V1_BASE}/orders/send-cod-otp`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          email: contact.email,
          phone: contact.phone,
          name: contact.name
        })
      });
      const res = await httpRes.json().catch(() => ({}));
      if (httpRes.ok && res?.success) {
        setCodResendTimer(30);
        triggerToast(`OTP dispatched to ${contact.email || contact.phone} 🔐`);
      } else {
        setCodOtpError(res?.message || res?.error || 'Failed to dispatch OTP. You can retry.');
      }
    } catch {
      setCodOtpError('Failed to send verification code. Please try again.');
    } finally {
      codInFlight.current = false;
      setCodOtpLoading(false);
    }
  };

  const handleVerifyAndPlaceCodOrder = async () => {
    if (codInFlight.current || prepaidInFlight.current) return;
    const contact = getCustomerContact();
    const cleanOtp = codOtpInput.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setCodOtpError('Please enter the 6-digit verification code');
      return;
    }
    setCodOtpError('');
    codInFlight.current = true;
    setCodOtpLoading(true);
    try {
      const { token, headers } = await getCheckoutAuthHeaders(true);
      if (!token) {
        setCodOtpError('Please sign in to verify your COD order.');
        return;
      }

      const httpRes = await fetch(`${API_V1_BASE}/orders/verify-cod-otp`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          email: contact.email,
          phone: contact.phone,
          otp: cleanOtp
        })
      });
      const res = await httpRes.json().catch(() => ({}));
      const verifiedToken = res?.data?.token || res?.token || '';
      if (httpRes.ok && res?.success && res.verified && verifiedToken) {
        setCodVerificationToken(verifiedToken);
        setShowCodOtpModal(false);
        triggerToast('✅ COD Verified! Placing your order...');
        await executeCodOrderPlacement(verifiedToken);
      } else {
        setCodOtpError(res?.message || res?.error || 'Invalid verification code');
      }
    } catch {
      setCodOtpError('Verification failed. Please check code and try again.');
    } finally {
      codInFlight.current = false;
      setCodOtpLoading(false);
    }
  };

  // Main Confirm Order Trigger
  const handleConfirmOrder = () => {
    if (!cartItems.length) {
      triggerToast('Your cart is empty');
      return;
    }
    if (!address) {
      triggerToast('Please select a delivery address');
      handleNav(`/address${addressQuery}`);
      return;
    }

    // 1. Cash on Delivery (COD) -> OTP Verification Modal
    if (selectedPayment === 'cod') {
      handleInitiateCodOtp();
      return;
    }

    // 2. Online Payment (UPI / Card / Netbanking) -> Official Razorpay Sandbox Checkout
    handleRazorpayPayment();
  };

  return (
    <div className="bg-[#f8f9fb] text-[#191c1e] font-sans antialiased min-h-screen pb-36 selection:bg-pink-100 selection:text-pink-600">
      {/* Top Header Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-gray-100 shadow-xs">
        <div className="flex items-center justify-between px-3 sm:px-6 lg:px-8 min-h-14 sm:h-16 py-2 sm:py-0 max-w-7xl mx-auto w-full gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              onClick={() => (onBack ? onBack() : handleNav(`/address${addressQuery}`))}
              className="p-1.5 sm:p-2 rounded-full hover:bg-slate-100 active:scale-95 text-[#FF3F6C] cursor-pointer transition-colors shrink-0"
              title="Back"
            >
              <span className="material-symbols-outlined text-2xl">arrow_back</span>
            </button>
            <div className="min-w-0">
              <h1 className="font-black text-sm sm:text-base md:text-lg text-[#191C1E] leading-tight truncate">
                Payment &amp; Final Review
              </h1>
              <span className="text-[10px] sm:text-xs text-slate-400 font-bold uppercase tracking-wider block truncate mt-0.5">
                Step 3 of 3 • 100% Secure Checkout
              </span>
            </div>
          </div>

          {/* Stepper (Desktop) */}
          <div className="hidden md:flex items-center gap-2 text-xs font-bold text-slate-400 shrink-0 mx-4">
            <span
              onClick={() => handleNav(isBuyNow ? '/user-home' : '/cart')}
              className="text-[#008644] font-extrabold flex items-center gap-1 cursor-pointer hover:underline"
            >
              <span className="w-5 h-5 rounded-full bg-[#008644] text-white flex items-center justify-center text-[10px]">
                ✓
              </span>
              {isBuyNow ? 'Product' : 'Cart'}
            </span>
            <span>─────</span>
            <span
              onClick={() => handleNav(`/address${addressQuery}`)}
              className="text-[#008644] font-extrabold flex items-center gap-1 cursor-pointer hover:underline"
            >
              <span className="w-5 h-5 rounded-full bg-[#008644] text-white flex items-center justify-center text-[10px]">
                ✓
              </span>
              Address
            </span>
            <span>─────</span>
            <span className="text-[#FF3F6C] font-extrabold flex items-center gap-1">
              <span className="w-5 h-5 rounded-full bg-[#FF3F6C] text-white flex items-center justify-center text-[10px]">
                3
              </span>
              Payment
            </span>
          </div>

          <div className="flex items-center gap-1 text-[11px] sm:text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full border border-emerald-100 shrink-0">
            <span className="material-symbols-outlined text-sm sm:text-base">lock</span>
            <span className="hidden sm:inline">256-Bit Encrypted</span>
            <span className="sm:hidden text-[10px]">Secure</span>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        {loading ? (
          <div className="py-20 text-center text-xs text-slate-400">Loading order checkout details...</div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Address Summary, Payment Options */}
            <div className="lg:col-span-7 space-y-6">
              {/* Delivery Address Summary Card */}
              <section className="bg-white p-5 sm:p-6 rounded-3xl shadow-sm border border-slate-100 space-y-2">
                <div className="flex justify-between items-center">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-base text-[#FF3F6C]">
                      location_on
                    </span>
                    Delivering To
                  </h2>
                  <button
                    onClick={() => handleNav(`/address${addressQuery}`)}
                    className="text-[#FF3F6C] font-bold text-xs px-3 py-1 rounded-full bg-pink-50 hover:bg-pink-100 transition-colors cursor-pointer"
                  >
                    Change Address
                  </button>
                </div>
                {address ? (
                  <div className="space-y-0.5 pt-1">
                    <p className="font-extrabold text-sm sm:text-base text-[#191c1e]">
                      {address.name} • <span className="text-xs text-slate-500 font-semibold">{address.phone}</span>
                    </p>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      {address.details} - {address.pincode}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-red-500 font-bold">No delivery address selected. Please choose an address.</p>
                )}
              </section>

              {/* Payment Method Selection */}
              <section className="space-y-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 px-1">
                  Select Payment Mode
                </h2>
                <div className="space-y-3">
                  {/* Option 1: Cash on Delivery (COD) */}
                  <div
                    onClick={() => {
                      if (!platformSettings.codEnabled) {
                        triggerToast('⚠️ Cash on Delivery is currently disabled by admin. Please pay online.');
                        return;
                      }
                      setSelectedPayment('cod');
                      setPaymentError('');
                      triggerToast('Selected Cash on Delivery (COD)');
                    }}
                    className={`p-4 sm:p-5 rounded-3xl shadow-sm flex items-center gap-4 relative overflow-hidden transition-all ${
                      !platformSettings.codEnabled
                        ? 'opacity-60 bg-gray-50 border border-gray-200 cursor-not-allowed'
                        : selectedPayment === 'cod'
                        ? 'bg-white ring-2 ring-[#FF3F6C] cursor-pointer'
                        : 'bg-white hover:bg-slate-50 border border-slate-100 cursor-pointer'
                    }`}
                  >
                    <div
                      className={`absolute top-0 right-0 px-3 py-0.5 rounded-bl-xl text-[9px] font-black uppercase tracking-wider ${
                        platformSettings.codEnabled
                          ? 'bg-[#008644] text-white'
                          : 'bg-gray-500 text-white'
                      }`}
                    >
                      {platformSettings.codEnabled ? 'Zero Advance Fee' : 'Temporarily Disabled'}
                    </div>
                    <div
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
                        selectedPayment === 'cod' && platformSettings.codEnabled
                          ? 'border-[#FF3F6C] bg-[#FF3F6C]'
                          : 'border-slate-300'
                      }`}
                    >
                      {selectedPayment === 'cod' && platformSettings.codEnabled && (
                        <div className="w-2 h-2 rounded-full bg-white" />
                      )}
                    </div>
                    <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0">
                      <span className="material-symbols-outlined text-2xl">payments</span>
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="font-extrabold text-sm sm:text-base text-[#191c1e]">
                          Cash on Delivery (COD)
                        </h3>
                        {!platformSettings.codEnabled && (
                          <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200">
                            Offline Mode
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {platformSettings.codEnabled
                          ? 'Pay cash or UPI to delivery rider at your doorstep.'
                          : 'Cash on delivery is currently paused by platform. Please pay online with UPI/Cards.'}
                      </p>
                    </div>
                  </div>

                  {/* Option 2: Pay Online (Real Meesho Style) */}
                  <div
                    onClick={() => {
                      setSelectedPayment('online');
                      setPaymentError('');
                      triggerToast('Selected Online Payment (UPI / Cards)');
                    }}
                    className={`rounded-3xl shadow-sm transition-all overflow-hidden cursor-pointer ${
                      selectedPayment !== 'cod'
                        ? 'bg-white ring-2 ring-[#FF3F6C] border-transparent'
                        : 'bg-white hover:bg-slate-50 border border-slate-100'
                    }`}
                  >
                    <div className="p-4 sm:p-5 flex items-center gap-4">
                      <div
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
                          selectedPayment !== 'cod'
                            ? 'border-[#FF3F6C] bg-[#FF3F6C]'
                            : 'border-slate-300'
                        }`}
                      >
                        {selectedPayment !== 'cod' && (
                          <div className="w-2 h-2 rounded-full bg-white" />
                        )}
                      </div>
                      <div className="w-11 h-11 rounded-2xl bg-pink-50 text-[#FF3F6C] flex items-center justify-center flex-shrink-0">
                        <span className="material-symbols-outlined text-2xl">account_balance_wallet</span>
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <h3 className="font-extrabold text-sm sm:text-base text-[#191c1e]">
                            Pay Online (UPI, Cards, Net Banking)
                          </h3>
                          <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black px-2 py-0.5 rounded-full">
                            Instant &amp; Secure ✨
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Google Pay, PhonePe, Cards, Net Banking &amp; Wallets
                        </p>
                      </div>
                    </div>

                    {selectedPayment !== 'cod' && (
                      <div className="px-4 sm:px-6 pb-4 pt-2 border-t border-slate-100 bg-[#fafbff] space-y-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50/80 p-2.5 rounded-xl border border-emerald-100">
                          <span className="material-symbols-outlined text-base text-emerald-600">verified_user</span>
                          <span>100% Safe &amp; Secure Payment with 256-bit SSL encryption.</span>
                        </div>
                        <p className="text-[11px] text-slate-400 px-1">
                          Fast &amp; secure checkout with instant order confirmation.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* Reseller Margin Option */}
              <section className="bg-indigo-50/60 p-5 rounded-3xl border border-indigo-100 space-y-3">
                <div className="flex justify-between items-center">
                  <div>
                    <h2 className="font-extrabold text-sm text-indigo-950 flex items-center gap-2">
                      <span className="material-symbols-outlined text-indigo-600">trending_up</span>
                      <span>Reselling this Order?</span>
                    </h2>
                    <p className="text-xs text-indigo-700/80 mt-0.5 leading-relaxed">
                      Enable if you are sending this directly to your customer.
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Toggle reselling this order"
                    aria-pressed={isReselling}
                    onClick={() => setIsReselling(!isReselling)}
                    className={`w-12 h-6 rounded-full transition-colors cursor-pointer relative p-0.5 flex-shrink-0 ${
                      isReselling ? 'bg-indigo-600' : 'bg-slate-300'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white shadow-md transition-transform ${
                        isReselling ? 'translate-x-6' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {isReselling && (
                  <div className="pt-2">
                    <label className="block text-xs font-bold text-indigo-900 mb-1">
                      Your Margin (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={marginAmount}
                      onChange={(e) => setMarginAmount(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full bg-white border border-indigo-200 rounded-xl p-2.5 font-bold text-sm focus:outline-none"
                    />
                  </div>
                )}
              </section>
            </div>

            {/* Right Column: Coupon Section & Price Breakdown */}
            <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-20">
              {/* Authentic Coupon Card */}
              <section className="bg-white p-4 sm:p-5 rounded-3xl shadow-sm border border-slate-100 space-y-3">
                <div className="flex justify-between items-center">
                  <h3 className="font-extrabold text-xs uppercase tracking-wider text-slate-700 flex items-center gap-2">
                    <span className="material-symbols-outlined text-[#FF3F6C] text-base">local_offer</span>
                    <span>Apply Coupon Code</span>
                  </h3>
                  {appliedCoupon && (
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      className="text-xs font-bold text-red-500 hover:text-red-700 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>

                {appliedCoupon ? (
                  <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-2xl flex items-center justify-between">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-black text-emerald-800 tracking-wider">
                          {appliedCoupon.code}
                        </span>
                        <span className="bg-emerald-200 text-emerald-900 text-[9px] font-black px-1.5 py-0.2 rounded uppercase">
                          Applied
                        </span>
                      </div>
                      <p className="text-[11px] text-emerald-700 font-semibold">
                        You saved ₹{couponDiscount} on this order! 🎉
                      </p>
                    </div>
                    <span className="material-symbols-outlined text-emerald-600 text-2xl">
                      check_circle
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => {
                          setCouponInput(e.target.value.toUpperCase());
                          setCouponError('');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleApplyCoupon();
                          }
                        }}
                        placeholder="Enter Coupon or Referral Code"
                        className="flex-1 bg-[#f8f9fb] border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-pink-400 tracking-wider uppercase"
                      />
                      <button
                        type="button"
                        onClick={() => handleApplyCoupon()}
                        disabled={couponLoading}
                        className="bg-[#FF3F6C] hover:bg-[#e02659] text-white px-4 py-2.5 rounded-xl font-extrabold text-xs shadow-xs cursor-pointer disabled:opacity-50 transition-all uppercase tracking-wider"
                      >
                        {couponLoading ? 'Checking...' : 'Apply'}
                      </button>
                    </div>

                    {couponError && (
                      <p className="text-[11px] font-bold text-red-500 flex items-center gap-1 animate-in fade-in">
                        <span className="material-symbols-outlined text-xs">error</span>
                        <span>{couponError}</span>
                      </p>
                    )}

                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setShowCouponModal(true)}
                        className="text-xs font-bold text-[#FF3F6C] hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-sm">redeem</span>
                        <span>View Available Coupons ({availableCoupons.length})</span>
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Payment Summary */}
              <section className="bg-white p-5 sm:p-6 rounded-3xl shadow-sm border border-slate-100 space-y-4">
                <h3 className="font-extrabold text-xs uppercase tracking-wider text-slate-400 border-b border-slate-100 pb-2.5">
                  Payment Summary ({cartItems.length} {cartItems.length === 1 ? 'item' : 'items'}{isBuyNow ? ' • Buy Now' : ''})
                </h3>

                <div className="space-y-3 text-xs sm:text-sm">
                  <div className="flex justify-between items-center text-slate-600">
                    <span>Products Subtotal</span>
                    <span className="font-bold text-[#191c1e]">₹{basePrice}</span>
                  </div>
                  <div className="flex justify-between items-start gap-2 text-slate-600">
                    <div>
                      <span>Delivery Charges</span>
                      {shippingQuote?.expectedSlaDays && cartItems.length > 0 && (
                        <p className="text-[10px] text-slate-400 font-medium mt-0.5">
                          Est. {shippingQuote.expectedSlaDays} day delivery
                          {activeShippingFee > 0 && shippingQuote.freeShippingThreshold > 0
                            ? ` • Free above ₹${shippingQuote.freeShippingThreshold}`
                            : ''}
                        </p>
                      )}
                      {shippingQuoteError && (
                        <p className="text-[10px] text-amber-600 font-semibold mt-0.5 flex items-center gap-1.5">
                          <span>Quote fallback applied</span>
                          <button
                            type="button"
                            onClick={() => setShippingQuoteRefreshKey((k) => k + 1)}
                            className="underline font-bold text-[#FF3F6C] cursor-pointer"
                          >
                            Retry
                          </button>
                        </p>
                      )}
                    </div>
                    {shippingQuoteLoading ? (
                      <span className="text-slate-400 font-bold text-xs animate-pulse">Calculating...</span>
                    ) : activeShippingFee === 0 ? (
                      <span className="text-[#008644] font-extrabold bg-green-50 px-2 py-0.5 rounded">
                        {formatShippingLabel(0)}
                      </span>
                    ) : (
                      <span className="font-extrabold text-[#191c1e]">
                        {formatShippingLabel(activeShippingFee)}
                      </span>
                    )}
                  </div>
                  {couponDiscount > 0 && (
                    <div className="flex justify-between items-center text-slate-600">
                      <span className="flex items-center gap-1">
                        <span>Coupon Discount</span>
                        <strong className="text-[10px] bg-pink-100 text-[#FF3F6C] font-black px-1.5 py-0.2 rounded">
                          {appliedCoupon?.code}
                        </strong>
                      </span>
                      <span className="text-[#008644] font-black">-₹{couponDiscount}</span>
                    </div>
                  )}
                  <div className="pt-3 border-t-2 border-dashed border-slate-200 flex justify-between items-center">
                    <span className="font-black text-[#191c1e] text-base">Total Payable</span>
                    <span className="font-black text-2xl text-[#FF3F6C]">₹{finalAmount}</span>
                  </div>
                </div>

                {/* Items in Order / Empty Cart State */}
                {cartItems.length === 0 ? (
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-center space-y-2 my-2">
                    <span className="material-symbols-outlined text-amber-600 text-3xl">shopping_cart</span>
                    <p className="text-xs font-bold text-amber-800">Your cart is empty (0 items)</p>
                    <p className="text-[11px] text-amber-700 leading-tight">
                      Please select an item from catalog or flash deals before checking out.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleNav('/user-home')}
                      className="px-4 py-2 bg-[#FF3F6C] text-white text-xs font-bold rounded-xl shadow-xs hover:bg-[#e02659] cursor-pointer"
                    >
                      Browse Products ➔
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2 pt-2 border-t border-slate-100 max-h-48 overflow-y-auto">
                    {cartItems.map((it) => (
                      <div key={it.id} className="flex items-center gap-3 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                        <img
                          src={it.product?.images?.[0] || it.product?.image || ''}
                          alt={it.product?.title}
                          className="w-10 h-10 rounded-lg object-cover"
                        />
                        <div className="flex-1 min-w-0 text-xs">
                          <p className="font-bold text-slate-800 truncate">{it.product?.title}</p>
                          <p className="text-[11px] text-slate-400">Qty: {it.quantity} • ₹{(it.product?.price || 0) + (it.affiliateMargin || (affiliateMargin > 0 ? affiliateMargin : 0))}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {paymentError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800 flex items-start gap-2"
                  >
                    <span className="material-symbols-outlined text-base text-rose-600 shrink-0">error</span>
                    <span>{paymentError}</span>
                  </div>
                )}

                {/* Confirm Order CTA with Contextual Label */}
                <button
                  onClick={handleConfirmOrder}
                  disabled={placingOrder || codOtpLoading || shippingQuoteLoading || !cartItems.length}
                  className="w-full py-4 bg-gradient-to-r from-[#FF3F6C] to-[#DF2457] text-white font-black text-sm sm:text-base rounded-2xl shadow-xl shadow-pink-500/30 active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer uppercase tracking-wider disabled:opacity-50"
                >
                  {placingOrder ? (
                    <>
                      <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      <span>Processing Order...</span>
                    </>
                  ) : shippingQuoteLoading ? (
                    <>
                      <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      <span>Updating shipping...</span>
                    </>
                  ) : (
                    <>
                      <span>
                        {selectedPayment === 'cod'
                          ? 'Place Order (COD)'
                          : `Pay ₹${finalAmount}`}
                      </span>
                      <span className="material-symbols-outlined text-lg">arrow_forward</span>
                    </>
                  )}
                </button>
              </section>

              {/* Guarantees */}
              <div className="bg-emerald-50/70 border border-emerald-200 p-4 rounded-3xl text-xs space-y-1 text-emerald-900">
                <span className="font-extrabold flex items-center gap-1">
                  <span className="material-symbols-outlined text-base text-emerald-600">verified</span>
                  MShoppy Quality Guarantee
                </span>
                <p className="text-emerald-800 text-[11px] leading-relaxed">
                  Easy 7-day doorstep replacement &amp; refund if you're not completely satisfied.
                </p>
              </div>
            </div>
          </div>
        )}
      </main>

      {showToast && toastMessage && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-lg border border-slate-700 animate-in fade-in">
          {toastMessage}
        </div>
      )}

      {/* Real Order Confirmed Modal with Prepaid Status Badges */}
      {confirmedOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-8 max-w-sm w-full text-center shadow-2xl border border-slate-100 animate-in fade-in zoom-in duration-200">
            <div className="w-18 h-18 bg-green-100 text-[#008644] rounded-full flex items-center justify-center mx-auto mb-3 animate-bounce">
              <span className="material-symbols-outlined text-4xl">verified</span>
            </div>
            <h3 className="text-2xl font-black text-[#191c1e] mb-1">Order Placed! 🎉</h3>
            <p className="text-xs text-slate-500 mb-2 leading-relaxed">
              Order ID: <span className="font-bold text-slate-800">#{confirmedOrder.id?.slice(0, 8)}</span>
            </p>

            {/* Prepaid vs COD Banner */}
            <div className="my-3 p-3 rounded-2xl bg-slate-50 border border-slate-100 text-xs">
              {confirmedOrder.paymentMethod !== 'COD' ? (
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1 font-black text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full text-[10px] uppercase">
                    <span className="material-symbols-outlined text-xs">check_circle</span>
                    Prepaid Payment Successful
                  </span>
                  <p className="text-slate-600 font-semibold pt-1">
                    Paid ₹{confirmedOrder.totalAmount} via <strong className="text-slate-900">{confirmedOrder.paymentMethod}</strong>
                  </p>
                  <p className="text-[10px] text-slate-400 font-mono">
                    Ref: {confirmedOrder.razorpayPaymentId || confirmedOrder.shippingAddress?.razorpayPaymentId || confirmedOrder.id}
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1 font-black text-blue-700 bg-blue-100 px-2.5 py-0.5 rounded-full text-[10px] uppercase">
                    Cash on Delivery
                  </span>
                  <p className="text-slate-600 font-semibold pt-1">
                    Please pay ₹{confirmedOrder.totalAmount} at doorstep to rider.
                  </p>
                </div>
              )}
            </div>



            <p className="text-xs text-slate-500 mb-4 leading-relaxed">
              {Number(confirmedOrder?.shippingAddress?.shippingFee || 0) > 0
                ? `Delivery initiated to your doorstep (Shipping: ₹${confirmedOrder.shippingAddress.shippingFee}).`
                : 'Free delivery initiated to your doorstep!'}
            </p>

            <div className="space-y-2">
              <button
                onClick={() => {
                  setConfirmedOrder(null);
                  handleNav('/orders');
                }}
                className="w-full bg-[#FF3F6C] hover:bg-[#e02d58] text-white py-3.5 rounded-2xl font-black text-xs shadow-lg shadow-pink-500/30 cursor-pointer transition-all uppercase tracking-wider"
              >
                Track in My Orders 📦
              </button>
              <button
                onClick={() => {
                  setConfirmedOrder(null);
                  handleNav('/user-home');
                }}
                className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 py-3 rounded-2xl font-bold text-xs cursor-pointer transition-all"
              >
                Continue Shopping
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Available Coupons & Generator Drawer Modal */}
      {showCouponModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-lg w-full max-h-[85vh] flex flex-col shadow-2xl border border-slate-100 animate-in slide-in-from-bottom-6 sm:zoom-in-95">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-pink-50 text-[#FF3F6C] flex items-center justify-center">
                  <span className="material-symbols-outlined text-xl">local_offer</span>
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-slate-900">Coupons &amp; Offers</h3>
                  <p className="text-[11px] text-slate-400 font-semibold">Active &amp; verified discounts for your cart</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCouponModal(false)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 text-slate-400 flex items-center justify-center cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4">
              {/* List of Verified Available Coupons */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 px-1">
                  Available Coupons &amp; Offers ({availableCoupons.length})
                </h4>

                {availableCoupons.length === 0 && (
                  <div className="py-8 text-center text-xs text-slate-400 font-medium bg-slate-50/60 rounded-2xl border border-dashed border-slate-200">
                    No active coupons available right now.
                  </div>
                )}

                {availableCoupons.map((c) => {
                  const isEligible = productSubtotal >= c.minOrder;
                  const isAlreadyApplied = appliedCoupon?.code === c.code;

                  return (
                    <div
                      key={c.id || c.code}
                      className={`p-4 rounded-2xl border transition-all ${
                        isAlreadyApplied
                          ? 'border-emerald-300 bg-emerald-50/50'
                          : 'border-slate-200 bg-slate-50/50 hover:bg-white hover:border-pink-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-black text-xs px-2.5 py-1 bg-white border border-dashed border-pink-300 text-[#FF3F6C] rounded-lg tracking-wider">
                              {c.code}
                            </span>
                          </div>
                          <p className="font-extrabold text-xs text-slate-900 pt-0.5">{c.title}</p>
                          <p className="text-[11px] text-slate-500 leading-snug">{c.description}</p>
                          <p className="text-[10px] text-slate-400 font-semibold pt-0.5">
                            Min Order: ₹{c.minOrder} • {isEligible ? 'Eligible on current cart' : `Add ₹${c.minOrder - productSubtotal} more`}
                          </p>
                        </div>

                        <div>
                          {isAlreadyApplied ? (
                            <span className="text-emerald-700 font-black text-xs bg-emerald-100 px-3 py-1.5 rounded-xl inline-flex items-center gap-1">
                              <span className="material-symbols-outlined text-sm">check</span>
                              Applied
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleApplyCoupon(c.code)}
                              disabled={!isEligible || couponLoading}
                              className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer transition-all ${
                                isEligible
                                  ? 'bg-[#FF3F6C] hover:bg-[#e02659] text-white shadow-xs'
                                  : 'bg-slate-200 text-slate-400 cursor-not-allowed opacity-70'
                              }`}
                            >
                              Apply
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Cash on Delivery (COD) OTP Verification Modal ── */}
      {showCodOtpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-rose-100 relative animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-rose-50 text-[#b7004d] flex items-center justify-center shadow-xs">
                  <span className="material-symbols-outlined text-xl">verified_user</span>
                </div>
                <div>
                  <h3 className="font-black text-sm text-slate-900 tracking-tight">
                    COD Order Verification
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Verify contact to confirm Cash on Delivery
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCodOtpModal(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer text-lg"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="py-5 space-y-4">
              <div className="p-3.5 rounded-2xl bg-rose-50/60 border border-rose-100 text-xs text-rose-900 flex items-start gap-2.5">
                <span className="material-symbols-outlined text-base text-[#b7004d] shrink-0 mt-0.5">mail</span>
                <p className="leading-relaxed">
                  We've sent a 6-digit verification code to <strong>{getCustomerContact().email || getCustomerContact().phone}</strong> to confirm your delivery address.
                </p>
              </div>

              {codOtpError && (
                <div className="p-3 rounded-xl bg-rose-100/80 border border-rose-200 text-xs font-bold text-rose-800 flex items-center gap-2 animate-in fade-in">
                  <span className="material-symbols-outlined text-sm">error</span>
                  <span>{codOtpError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 text-center">
                  Enter 6-Digit OTP Code
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={codOtpInput}
                  onChange={(e) => setCodOtpInput(e.target.value.replace(/\D/g, ''))}
                  placeholder="• • • • • •"
                  autoFocus
                  className="w-full bg-slate-50 border-2 border-slate-200 focus:border-[#b7004d] rounded-2xl px-4 py-3.5 text-center text-2xl font-mono font-black tracking-[0.4em] text-slate-900 focus:outline-none transition-colors"
                />
              </div>

              {/* Resend Cooldown */}
              <div className="flex items-center justify-between text-xs pt-1">
                {codResendTimer > 0 ? (
                  <span className="text-slate-400 font-medium">
                    Resend OTP in 00:{codResendTimer < 10 ? `0${codResendTimer}` : codResendTimer}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleInitiateCodOtp}
                    disabled={codOtpLoading}
                    className="text-[#b7004d] hover:text-[#900030] font-black cursor-pointer transition-colors"
                  >
                    Resend Verification Code
                  </button>
                )}
                <span className="text-[11px] text-slate-400">Valid for 10 mins</span>
              </div>

              {/* Verify & Place Button */}
              <button
                type="button"
                onClick={handleVerifyAndPlaceCodOrder}
                disabled={codOtpLoading || shippingQuoteLoading || !/^\d{6}$/.test(codOtpInput.trim())}
                className="w-full py-3.5 bg-gradient-to-r from-[#b7004d] to-[#ff527b] hover:opacity-95 text-white font-black text-xs uppercase tracking-wider rounded-2xl shadow-lg shadow-pink-500/25 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {codOtpLoading ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                    <span>Verifying Code...</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-base">verified</span>
                    <span>Verify & Place Order (₹{finalAmount})</span>
                  </>
                )}
              </button>

              <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400 pt-1">
                <span className="material-symbols-outlined text-xs text-emerald-600">lock</span>
                <span>Protected by MShoppy Anti-Fraud COD Shield</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Navigation */}
      <AppBottomNav role="customer" homePath="/user-home" activeNav="cart" onNavigate={handleNav} />
    </div>
  );
}
