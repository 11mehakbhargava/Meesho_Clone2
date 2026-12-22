import axios from 'axios';
import { API_V1_BASE } from '../config/apiConfig';
import { resolveClientAuthToken } from '../utils/authToken';

const plansHttp = axios.create();

plansHttp.interceptors.request.use(async (config) => {
  config.headers = config.headers || {};
  if (!config.headers.Authorization) {
    const token = await resolveClientAuthToken('dropshipper');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

/**
 * 1. Fetch active subscription plans, top-up packs, and current user's subscription
 */
export const getDropshipperPlansApi = async () => {
  const response = await plansHttp.get(`${API_V1_BASE}/dropshipper/plans`);
  return response.data;
};

/**
 * 2. Create Razorpay / free order for a subscription plan
 */
export const createPlanOrderApi = async (planId) => {
  const response = await plansHttp.post(`${API_V1_BASE}/dropshipper/plans/create-order`, { planId });
  return response.data;
};

/**
 * 3. Verify payment (or free activation) and activate plan subscription
 */
export const verifyAndActivatePlanApi = async (payload) => {
  const response = await plansHttp.post(`${API_V1_BASE}/dropshipper/plans/verify-and-activate`, payload);
  return response.data;
};

/**
 * 4. Create Razorpay order for a product slot top-up pack
 */
export const createTopUpOrderApi = async (packId) => {
  const response = await plansHttp.post(`${API_V1_BASE}/dropshipper/top-ups/create-order`, { packId });
  return response.data;
};

/**
 * 5. Verify top-up payment and add slots to active subscription
 */
export const verifyAndActivateTopUpApi = async (payload) => {
  const response = await plansHttp.post(`${API_V1_BASE}/dropshipper/top-ups/verify-and-activate`, payload);
  return response.data;
};

/**
 * 6. Fetch authenticated dropshipper's hosted shop + subscription + quota
 */
export const getDropshipperShopApi = async () => {
  const response = await plansHttp.get(`${API_V1_BASE}/dropshipper/shop`);
  return response.data;
};

/**
 * 7. Create a new hosted shop
 */
export const createDropshipperShopApi = async (payload) => {
  const response = await plansHttp.post(`${API_V1_BASE}/dropshipper/shop`, payload);
  return response.data;
};

/**
 * 8. Update hosted shop branding details
 */
export const updateDropshipperShopApi = async (payload) => {
  const response = await plansHttp.put(`${API_V1_BASE}/dropshipper/shop`, payload);
  return response.data;
};

/**
 * 9. List wholesale products added to the dropshipper's hosted shop
 */
export const getDropshipperShopProductsApi = async () => {
  const response = await plansHttp.get(`${API_V1_BASE}/dropshipper/shop/products`);
  return response.data;
};

/**
 * 10. Add a wholesale product to the hosted shop
 */
export const addDropshipperShopProductApi = async (payload) => {
  const response = await plansHttp.post(`${API_V1_BASE}/dropshipper/shop/products`, payload);
  return response.data;
};

/**
 * 11. Update a hosted shop product (sellingPrice, isActive, etc.)
 */
export const updateDropshipperShopProductApi = async (id, payload) => {
  const response = await plansHttp.put(`${API_V1_BASE}/dropshipper/shop/products/${encodeURIComponent(id)}`, payload);
  return response.data;
};

/**
 * 12. Remove a wholesale product from the hosted shop (frees quota slot)
 */
export const deleteDropshipperShopProductApi = async (id) => {
  const response = await plansHttp.delete(`${API_V1_BASE}/dropshipper/shop/products/${encodeURIComponent(id)}`);
  return response.data;
};

/**
 * 13. Preview withdrawal commission fee breakdown
 */
export const getCommissionPreviewApi = async (amount) => {
  const response = await plansHttp.get(
    `${API_V1_BASE}/dropshipper/settlements/commission-preview?amount=${encodeURIComponent(amount)}`
  );
  return response.data;
};

/**
 * 14. Public unauthenticated hosted shop storefront fetch
 */
export const getPublicDropshipperShopApi = async (slug) => {
  const response = await axios.get(`${API_V1_BASE}/public/shops/${encodeURIComponent(slug)}`);
  return response.data;
};
