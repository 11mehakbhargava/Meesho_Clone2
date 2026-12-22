// frontend/src/services/supplierApiService.js
import { API_BASE } from '../config/apiConfig';
import { store } from '../redux/store';
import { loginSuccess, updateProfileSuccess, logout } from '../redux/userSlice';

const API_BASE_URL = API_BASE;

const TOKEN_KEY = 'meesho_supplier_token';
const SUPPLIER_KEY = 'meesho_supplier_user';
const IMPERSONATED_STORE_KEY = 'meesho_supplier_impersonated_store';

const PROFILE_CACHE_TTL_MS = 30 * 1000;
let cachedProfile = null;
let cachedProfileTimestamp = 0;
let cachedProfileToken = null;
let inFlightProfilePromise = null;

function invalidateSupplierProfileCache() {
  cachedProfile = null;
  cachedProfileTimestamp = 0;
  cachedProfileToken = null;
  inFlightProfilePromise = null;
}

/**
 * Build a default store name without appending "'s Store" when it already ends with "Store".
 */
export function buildDefaultStoreName(rawName, fallback = 'Supplier') {
  const base = (typeof rawName === 'string' && rawName.trim()) || fallback;
  if (/\bstore$/i.test(base)) {
    return base;
  }
  return `${base}'s Store`;
}

/**
 * Clean accidental duplicate "Store's Store" suffixes for display.
 */
export function formatStoreDisplayName(rawName) {
  if (typeof rawName !== 'string') return '';
  const trimmed = rawName.trim();
  if (!trimmed) return '';
  return trimmed.replace(/\bstore's\s+store$/i, (match) =>
    match.startsWith('S') ? 'Store' : 'store'
  );
}

/**
 * Super Admin Store Context Helpers (100% Store-Scoped Impersonation)
 */
export function getImpersonatedStore() {
  try {
    const raw = localStorage.getItem(IMPERSONATED_STORE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setImpersonatedStore(storeObj) {
  try {
    if (!storeObj || !storeObj.id) return null;
    const normalized = {
      id: storeObj.id,
      storeName: storeObj.storeName || storeObj.fullName || 'Supplier Store',
      fullName: storeObj.fullName || '',
      email: storeObj.email || '',
      tier: storeObj.tier || 'Silver',
    };
    localStorage.setItem(IMPERSONATED_STORE_KEY, JSON.stringify(normalized));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('supplier-impersonation-changed', { detail: normalized }));
    }
    return normalized;
  } catch {
    return null;
  }
}

export function clearImpersonatedStore() {
  try {
    localStorage.removeItem(IMPERSONATED_STORE_KEY);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('supplier-impersonation-changed', { detail: null }));
    }
  } catch { /* ignore */ }
}

function getActiveImpersonateId() {
  const current = getCurrentSupplier();
  if ((current?.supplierRole || '').toUpperCase() !== 'SUPPLIER_SUPER_ADMIN') {
    return null;
  }
  return getImpersonatedStore()?.id || null;
}

/**
 * Session Token & User storage helpers
 */
export function getAuthToken() {
  try {
    const directToken =
      localStorage.getItem(TOKEN_KEY) ||
      localStorage.getItem('supplierToken') ||
      localStorage.getItem('supplier_token') ||
      localStorage.getItem('mshoppy_supplier_token');

    if (directToken && directToken !== 'null' && directToken !== 'undefined') {
      return directToken;
    }

    // Fallback: Check stored supplier / user profile object
    const rawUser =
      localStorage.getItem(SUPPLIER_KEY) ||
      localStorage.getItem('supplier');

    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      const possibleToken = parsed?.token;
      if (possibleToken) return possibleToken;
    }

    return null;
  } catch {
    return null;
  }
}

export function getCurrentSupplier() {
  try {
    const raw =
      localStorage.getItem(SUPPLIER_KEY) ||
      localStorage.getItem('supplier');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveAuthSession(token, supplier, isNewLogin = false) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem('supplierToken', token);
    }
    if (supplier) {
      localStorage.setItem(SUPPLIER_KEY, JSON.stringify(supplier));
      localStorage.setItem('supplier', JSON.stringify(supplier));

      // 1. Reactive CustomEvent broadcast for active tab components (Header, Sidebar, Forms)
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('supplier-profile-updated', { detail: supplier })
        );
      }

      // 2. Synchronize Redux user slice state reactively
      try {
        if (store && store.dispatch) {
          if (isNewLogin) {
            store.dispatch(loginSuccess(supplier));
          } else {
            store.dispatch(updateProfileSuccess(supplier));
          }
        }
      } catch (reduxErr) {
        console.warn('Redux sync warning in saveAuthSession:', reduxErr);
      }
    }
  } catch (err) {
    console.error('Failed to save session to localStorage:', err);
  }
}

export function clearAuthSession() {
  invalidateSupplierProfileCache();
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(SUPPLIER_KEY);
    localStorage.removeItem('supplierToken');
    localStorage.removeItem('supplier');
    localStorage.removeItem(IMPERSONATED_STORE_KEY);

    // 1. Reactive CustomEvent broadcast for active tab
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('supplier-session-cleared'));
    }

    // 2. Synchronize Redux user slice logout
    try {
      if (store && store.dispatch) {
        store.dispatch(logout());
      }
    } catch (reduxErr) {
      console.warn('Redux logout warning in clearAuthSession:', reduxErr);
    }
  } catch (err) {
    console.error('Failed to clear session from localStorage:', err);
  }
}

/**
 * Helper to make API requests with Authorization header
 */
async function request(endpoint, options = {}) {
  const { skipAuth = false, ...fetchOptions } = options;
  const headers = {
    ...fetchOptions.headers,
  };

  // If not FormData, attach Content-Type: application/json
  if (!(fetchOptions.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  // Attach stored Bearer token ONLY when not skipped and no explicit Authorization header was supplied
  if (!skipAuth && !headers['Authorization'] && !headers['authorization']) {
    const token = getAuthToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }

  // Attach Super Admin store impersonation header when operating inside a specific Store Owner's context
  const impersonateId = getActiveImpersonateId();
  if (
    impersonateId &&
    !endpoint.startsWith('/supplier/super-admin') &&
    !endpoint.startsWith('/supplier/auth')
  ) {
    headers['X-Impersonate-Supplier-Id'] = impersonateId;
  }

  const url = `${API_BASE_URL}${endpoint}`;

  try {
    const response = await fetch(url, {
      ...fetchOptions,
      headers,
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const err = new Error(data.message || data.error || data.details || `API error (${response.status})`);
      err.status = response.status;
      err.approvalStatus = data.approvalStatus || null;
      err.rejectionReason = data.rejectionReason || null;
      err.isSuspended = Boolean(data.isSuspended);
      throw err;
    }

    return data;
  } catch (error) {
    console.warn(`[SupplierAPI] Request to ${endpoint} failed:`, error.message);
    if (error.name === 'TypeError' && (error.message.includes('fetch') || error.message.includes('NetworkError'))) {
      throw new Error(`Backend server is offline or unreachable at ${API_BASE_URL}.`, { cause: error });
    }
    throw error;
  }
}

/**
 * ========================================================
 * 1. AUTHENTICATION & ONBOARDING
 * ========================================================
 */

// Login Supplier (PostgreSQL Database + Firebase UID Based)
export async function loginSupplier({ firebaseUid, email, phone, password, idToken }) {
  const data = await request('/supplier/auth/login', {
    method: 'POST',
    skipAuth: !idToken,
    headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
    body: JSON.stringify({ firebaseUid, email, phone, password }),
  });

  const sessionToken = data.token || idToken;
  if (data.user && sessionToken) {
    invalidateSupplierProfileCache();
    saveAuthSession(sessionToken, data.user, true);
  }
  return data;
}

// Register New Supplier (Firebase UID Based)
export async function registerSupplier(supplierData) {
  const { firebaseUid, email, fullName, storeName, phone, name, password, idToken } = supplierData;
  const data = await request('/supplier/auth/register', {
    method: 'POST',
    skipAuth: !idToken,
    headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
    body: JSON.stringify({
      firebaseUid,
      email,
      fullName: fullName || name || 'Supplier Partner',
      storeName: storeName ? formatStoreDisplayName(storeName) : buildDefaultStoreName(fullName || name, 'Supplier'),
      phone: phone || null,
      ...(password ? { password } : {}),
    }),
  });

  const sessionToken = data.token || idToken;
  if (data.user && sessionToken && !data.pendingApproval && data.approvalStatus !== 'PENDING') {
    invalidateSupplierProfileCache();
    saveAuthSession(sessionToken, data.user, true);
  }
  return data;
}

// Logout
export async function logoutSupplier() {
  clearAuthSession();
  try {
    await request('/supplier/auth/logout', { method: 'POST' });
  } catch { /* ignore */ }
}

/**
 * ========================================================
 * 2. SUPPLIER PROFILE & VERIFICATION
 * ========================================================
 */

// Get Logged In Supplier Profile (with in-flight deduplication and 30s cache)
export async function fetchSupplierProfile({ forceRefresh = false } = {}) {
  const currentToken = getAuthToken();

  if (
    !forceRefresh &&
    cachedProfile &&
    cachedProfileToken === currentToken &&
    Date.now() - cachedProfileTimestamp < PROFILE_CACHE_TTL_MS
  ) {
    return cachedProfile;
  }

  if (!forceRefresh && inFlightProfilePromise) {
    return inFlightProfilePromise;
  }

  const requestPromise = (async () => {
    const data = await request('/supplier/auth/me');
    if (data.supplier) {
      cachedProfile = data.supplier;
      cachedProfileTimestamp = Date.now();
      cachedProfileToken = getAuthToken();
      saveAuthSession(cachedProfileToken, data.supplier);
    }
    return data.supplier;
  })().finally(() => {
    if (inFlightProfilePromise === requestPromise) {
      inFlightProfilePromise = null;
    }
  });

  inFlightProfilePromise = requestPromise;
  return requestPromise;
}

// Update General Profile Info (Store name, phone, etc.)
export async function updateSupplierProfile(profileData) {
  const data = await request('/supplier/profile', {
    method: 'PUT',
    body: JSON.stringify(profileData),
  });
  if (data.supplier) {
    cachedProfile = data.supplier;
    cachedProfileTimestamp = Date.now();
    cachedProfileToken = getAuthToken();
    saveAuthSession(cachedProfileToken, data.supplier);
  }
  return data.supplier;
}

// Update Bank & UPI Details
export async function updateBankDetails(bankData) {
  const data = await request('/supplier/profile/bank', {
    method: 'PUT',
    body: JSON.stringify(bankData),
  });
  if (data.bankDetails) {
    invalidateSupplierProfileCache();
    const current = getCurrentSupplier() || {};
    const updated = { ...current, bankDetails: data.bankDetails };
    saveAuthSession(getAuthToken(), updated);
  }
  return data.bankDetails;
}

// Update GST & Tax Details
export async function updateGstDetails(gstData) {
  const data = await request('/supplier/profile/gst', {
    method: 'PUT',
    body: JSON.stringify(gstData),
  });
  if (data.gstDetails) {
    invalidateSupplierProfileCache();
    const current = getCurrentSupplier() || {};
    const updated = { ...current, gstDetails: data.gstDetails };
    saveAuthSession(getAuthToken(), updated);
  }
  return data.gstDetails;
}

// Get Supplier KYC Application & Status
export async function fetchSupplierKyc() {
  const data = await request('/supplier/kyc');
  return data;
}

// Submit or Re-submit Supplier KYC Application
export async function submitSupplierKyc(kycPayload) {
  const data = await request('/supplier/kyc', {
    method: 'POST',
    body: JSON.stringify(kycPayload),
  });
  return data;
}

/**
 * ========================================================
 * 3. DASHBOARD, INVENTORY & PRODUCTS
 * ========================================================
 */

// Get Dashboard Statistics (sales, orders, revenue)
export async function fetchDashboardStats() {
  const data = await request('/supplier/dashboard-stats');
  return data.data;
}

// Get Supplier Catalog / Products
export async function fetchSupplierProducts(params = {}) {
  const query = new URLSearchParams(params).toString();
  const endpoint = `/supplier/products${query ? `?${query}` : ''}`;
  const data = await request(endpoint);
  return data;
}

// Add New Product (Supports FormData with uploaded images)
export async function createSupplierProduct(payload) {
  let body;
  let headers = {};

  if (payload instanceof FormData) {
    body = payload;
    // Let browser set multipart boundary
  } else {
    body = JSON.stringify(payload);
    headers['Content-Type'] = 'application/json';
  }

  const data = await request('/supplier/products', {
    method: 'POST',
    headers,
    body,
  });
  return data.data;
}

// Update Product (Supports FormData with uploaded images or standard JSON)
export async function updateSupplierProduct(productId, updateData) {
  let body;
  let headers = {};

  if (updateData instanceof FormData) {
    body = updateData;
    // Let browser set multipart boundary
  } else {
    body = JSON.stringify(updateData);
    headers['Content-Type'] = 'application/json';
  }

  const data = await request(`/supplier/products/${productId}`, {
    method: 'PUT',
    headers,
    body,
  });
  return data.data;
}

// Fast Inline Row-Level Stock Update (Stepper & Direct Input)
export async function updateSupplierProductStock(productId, stockOrDelta) {
  const payload = typeof stockOrDelta === 'object' ? stockOrDelta : { stock: Number(stockOrDelta) };
  const data = await request(`/supplier/products/${productId}/stock`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return data;
}

// 1-Click Fast Price Recommendation Application
export async function updateSupplierProductPrice(productId, price) {
  const data = await request(`/supplier/products/${productId}/price`, {
    method: 'PATCH',
    body: JSON.stringify({ price: Number(price) }),
  });
  return data;
}

// Delete Product
export async function deleteSupplierProduct(productId) {
  return request(`/supplier/products/${productId}`, {
    method: 'DELETE',
  });
}

// Bulk Update Products (Stock or Price)
export async function bulkUpdateSupplierProducts(payload) {
  const data = await request('/supplier/products/bulk', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return data;
}

// Bulk Delete Products
export async function bulkDeleteSupplierProducts(productIds) {
  const data = await request('/supplier/products/bulk-delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ productIds }),
  });
  return data;
}

// Bulk Upload Products (CSV / Excel Mass Import)
export async function bulkUploadSupplierProducts(products) {
  const data = await request('/supplier/products/bulk-upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ products }),
  });
  return data;
}

// Get Categories
export async function fetchCategories() {
  try {
    const data = await request('/supplier/categories');
    if (data?.data && Array.isArray(data.data) && data.data.length > 0) {
      return data.data;
    }
  } catch (err) {
    console.warn('[SupplierAPI] Primary fetchCategories failed, trying public fallback:', err.message);
  }
  try {
    const res = await fetch(`${API_BASE_URL}/categories`);
    if (res.ok) {
      const json = await res.json();
      return json?.data || [];
    }
  } catch (e) {
    console.warn('[SupplierAPI] Public categories fallback failed:', e);
  }
  return [];
}

// Get Category Dynamic Attributes Schema (Taxonomy / Custom DB Schema)
export async function fetchCategoryAttributes(slug) {
  if (!slug || slug === 'CUSTOM') return [];
  try {
    const data = await request(`/categories/${encodeURIComponent(slug)}/attributes`);
    return data?.attributes || [];
  } catch (error) {
    console.warn(`[SupplierAPI] Failed to fetch category attributes for ${slug}:`, error.message);
    return [];
  }
}

// Get Orders for Supplier
export async function fetchSupplierOrders() {
  const data = await request('/supplier/orders');
  return data.data || [];
}

// Update Order Status (supports optional item-level targeting)
export async function updateOrderStatus(orderId, orderStatus, orderItemId = null) {
  const payload = { orderStatus };
  if (orderItemId) payload.orderItemId = orderItemId;
  const data = await request(`/supplier/orders/${orderId}/status`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return data.data;
}

// Get Settlements & Payouts (Finance)
export async function fetchSupplierSettlements() {
  const data = await request('/supplier/finance-settlements');
  return data.data;
}

// Get Monthly GSTR-1 & HSN Tax Report (Finance)
export async function fetchSupplierGstReport(month = '') {
  const q = month ? `?month=${encodeURIComponent(month)}` : '';
  const data = await request(`/supplier/finance-settlements/gst-report${q}`);
  return data.data;
}

// Request Escrow / Settled Payout Withdrawal to Registered Bank Account
export async function requestSupplierPayout(amount, notes = '') {
  const data = await request('/supplier/finance-settlements/withdraw', {
    method: 'POST',
    body: JSON.stringify({ amount, notes }),
  });
  return data;
}

// Get Supplier Analytics & Performance
export async function fetchSupplierAnalytics() {
  const data = await request('/supplier/analytics');
  return data.data;
}

export function downloadOrderInvoice(orderId) {
  const token = getAuthToken();
  const impersonateId = getActiveImpersonateId();
  const params = new URLSearchParams();
  if (token) params.set('token', token);
  if (impersonateId) params.set('supplierId', impersonateId);
  const qs = params.toString();
  const url = `${API_BASE_URL}/supplier/orders/${orderId}/invoice${qs ? `?${qs}` : ''}`;
  window.open(url, '_blank');
}

export function downloadShippingLabel(orderId) {
  const token = getAuthToken();
  const impersonateId = getActiveImpersonateId();
  const params = new URLSearchParams();
  if (token) params.set('token', token);
  if (impersonateId) params.set('supplierId', impersonateId);
  const qs = params.toString();
  const url = `${API_BASE_URL}/supplier/orders/${orderId}/shipping-label${qs ? `?${qs}` : ''}`;
  window.open(url, '_blank');
}

export async function downloadBatchShippingLabels(orderIds) {
  const token = getAuthToken();
  const impersonateId = getActiveImpersonateId();
  const res = await fetch(`${API_BASE_URL}/supplier/orders/batch-shipping-labels`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(impersonateId ? { 'X-Impersonate-Supplier-Id': impersonateId } : {}),
    },
    body: JSON.stringify({ orderIds }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to download batch labels' }));
    throw new Error(err.error || 'Failed to download batch labels');
  }
  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `BatchShippingLabels-${orderIds.length}-Orders.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

export async function bulkUpdateSupplierOrderStatus(orderIds, status) {
  const data = await request('/supplier/orders/bulk-status', {
    method: 'POST',
    body: JSON.stringify({ orderIds, status }),
  });
  return data;
}

export async function fetchSupplierReturns() {
  const data = await request('/supplier/returns');
  return data.data;
}

export async function updateReturnStatus(id, status, extra = {}) {
  const data = await request(`/supplier/returns/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status, ...extra }),
  });
  return data;
}

// Upload Unboxing Proof Photos & Videos for SPF Claims
export async function uploadReturnProofMedia(files) {
  const token = getAuthToken();
  const impersonateId = getActiveImpersonateId();
  const authHeaders = {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(impersonateId ? { 'X-Impersonate-Supplier-Id': impersonateId } : {}),
  };
  const formData = new FormData();
  if (Array.isArray(files)) {
    files.forEach((f) => formData.append('proofs', f));
  } else if (files instanceof FileList) {
    Array.from(files).forEach((f) => formData.append('proofs', f));
  } else if (files instanceof FormData) {
    const res = await fetch(`${API_BASE_URL}/supplier/returns/upload-proof`, {
      method: 'POST',
      headers: authHeaders,
      body: files,
    });
    return res.json();
  }

  const res = await fetch(`${API_BASE_URL}/supplier/returns/upload-proof`, {
    method: 'POST',
    headers: authHeaders,
    body: formData,
  });
  return res.json();
}

// Submit SPF (Supplier Protection Fund) Claim
export async function submitSpfClaim(claimData) {
  const data = await request('/supplier/returns/spf-claims', {
    method: 'POST',
    body: JSON.stringify(claimData),
  });
  return data;
}

// Fetch SPF Claims History & Stats
export async function fetchSpfClaims() {
  const data = await request('/supplier/returns/spf-claims', {
    method: 'GET',
  });
  return data;
}

// Product Reviews & Ratings (UGC & Feedback)
export async function fetchSupplierReviews() {
  const data = await request('/supplier/reviews');
  return data.data;
}

export async function replyToSupplierReview(reviewId, reply) {
  const data = await request(`/supplier/reviews/${reviewId}/reply`, {
    method: 'POST',
    body: JSON.stringify({ reply }),
  });
  return data;
}

/**
 * ========================================================
 * 12. TEAM & RBAC PERMISSIONS HUB (100% Database-Driven)
 * ========================================================
 */

/**
 * Fetch all supplier & staff profiles with their database roles and permissions
 */
export async function fetchSupplierStaffList() {
  return request('/supplier/rbac/staff', { method: 'GET' });
}

/**
 * Fetch current logged-in supplier's active permissions from database
 */
export async function fetchMySupplierPermissions() {
  return request('/supplier/rbac/my-permissions', { method: 'GET' });
}

/**
 * Update a supplier or staff profile's role, permissions, and station
 */
export async function updateSupplierStaffPermissions(id, payload) {
  return request(`/supplier/rbac/staff/${id}/permissions`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

/**
 * Create/Invite a new staff member under the supplier store
 */
export async function createSupplierStaff(payload) {
  return request('/supplier/rbac/staff', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Remove or deactivate a staff member
 */
export async function deleteSupplierStaff(id) {
  return request(`/supplier/rbac/staff/${id}`, {
    method: 'DELETE',
  });
}

/**
 * Toggle active/suspended status of a staff member
 */
export async function toggleSupplierStaffStatus(id, isActive) {
  return request(`/supplier/rbac/staff/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ isActive }),
  });
}

/**
 * Update staff member's basic profile details (name, phone, station)
 */
export async function updateSupplierStaffProfile(id, payload) {
  return request(`/supplier/rbac/staff/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

/**
 * Fetch Live Staff Activity & Audit Trail for Store Owner
 */
export async function fetchSupplierAuditTrail(limit = 50) {
  const data = await request(`/supplier/rbac/audit-trail?limit=${limit}`);
  return data.logs || [];
}

/**
 * Reset a staff member's PostgreSQL password (Store Owner / Admin)
 */
export async function resetSupplierStaffPassword(id, password = '') {
  return request(`/supplier/rbac/staff/${id}/reset-password`, {
    method: 'PATCH',
    body: JSON.stringify({ password: password || undefined }),
  });
}

/**
 * Change own PostgreSQL login password
 */
export async function changeMySupplierPassword(currentPassword, newPassword) {
  return request('/supplier/rbac/change-password', {
    method: 'PATCH',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

/**
 * ========================================================
 * 13. SUPPLIER SUPER ADMIN CONSOLE APIS (Singleton Role)
 * ========================================================
 */

export async function fetchSuperAdminOverview() {
  return request('/supplier/super-admin/overview', { method: 'GET' });
}

export async function fetchSuperAdminOwners({ status = 'ALL', search = '' } = {}) {
  const qs = new URLSearchParams();
  if (status) qs.set('status', status);
  if (search) qs.set('search', search);
  return request(`/supplier/super-admin/owners?${qs.toString()}`, { method: 'GET' });
}

export async function createSuperAdminOwner(payload) {
  return request('/supplier/super-admin/owners', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function reviewSuperAdminOwner(id, decision, reason = '') {
  return request(`/supplier/super-admin/owners/${id}/approval`, {
    method: 'PATCH',
    body: JSON.stringify({ decision, reason }),
  });
}

export async function toggleSuperAdminOwnerStatus(id, isActive, cascadeTeam = false) {
  return request(`/supplier/super-admin/owners/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ isActive, cascadeTeam }),
  });
}

export async function resetSuperAdminOwnerPassword(id, password = '') {
  return request(`/supplier/super-admin/owners/${id}/reset-password`, {
    method: 'PATCH',
    body: JSON.stringify({ password: password || undefined }),
  });
}

export async function resetSuperAdminStaffPassword(id, password = '') {
  return request(`/supplier/super-admin/staff/${id}/reset-password`, {
    method: 'PATCH',
    body: JSON.stringify({ password: password || undefined }),
  });
}

export async function toggleSuperAdminStaffStatus(id, isActive) {
  return request(`/supplier/super-admin/staff/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ isActive }),
  });
}

export default {
  getAuthToken,
  getCurrentSupplier,
  saveAuthSession,
  clearAuthSession,
  buildDefaultStoreName,
  formatStoreDisplayName,
  getImpersonatedStore,
  setImpersonatedStore,
  clearImpersonatedStore,
  loginSupplier,
  registerSupplier,
  logoutSupplier,
  fetchSupplierProfile,
  updateSupplierProfile,
  updateBankDetails,
  updateGstDetails,
  fetchSupplierKyc,
  submitSupplierKyc,
  fetchDashboardStats,
  fetchSupplierProducts,
  createSupplierProduct,
  updateSupplierProduct,
  updateSupplierProductStock,
  updateSupplierProductPrice,
  deleteSupplierProduct,
  bulkUpdateSupplierProducts,
  bulkDeleteSupplierProducts,
  bulkUploadSupplierProducts,
  fetchCategories,
  fetchCategoryAttributes,
  fetchSupplierOrders,
  updateOrderStatus,
  fetchSupplierSettlements,
  fetchSupplierGstReport,
  requestSupplierPayout,
  fetchSupplierAnalytics,
  downloadOrderInvoice,
  downloadShippingLabel,
  downloadBatchShippingLabels,
  bulkUpdateSupplierOrderStatus,
  fetchSupplierReturns,
  updateReturnStatus,
  uploadReturnProofMedia,
  submitSpfClaim,
  fetchSpfClaims,
  fetchSupplierReviews,
  replyToSupplierReview,
  fetchSupplierStaffList,
  fetchMySupplierPermissions,
  updateSupplierStaffPermissions,
  createSupplierStaff,
  deleteSupplierStaff,
  toggleSupplierStaffStatus,
  updateSupplierStaffProfile,
  fetchSupplierAuditTrail,
  resetSupplierStaffPassword,
  changeMySupplierPassword,
  fetchSuperAdminOverview,
  fetchSuperAdminOwners,
  createSuperAdminOwner,
  reviewSuperAdminOwner,
  toggleSuperAdminOwnerStatus,
  resetSuperAdminOwnerPassword,
  resetSuperAdminStaffPassword,
  toggleSuperAdminStaffStatus,
};
