import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import {
  Crown,
  PackagePlus,
  Percent,
  IndianRupee,
  Plus,
  RefreshCw,
  Edit2,
  Trash2,
  ToggleLeft,
  ToggleRight,
  Store,
  Users,
  TrendingUp,
  Layers,
  Calculator,
  Save,
  Loader2,
  Wallet,
} from 'lucide-react';
import { API_V1_BASE } from '../../../config/apiConfig';
import { resolveAdminAuthToken } from '../../../utils/authToken';
import { confirmAction } from '../../../utils/adminSwal';
import PlanFormModal from './PlanFormModal';
import TopUpFormModal from './TopUpFormModal';

const BASE_URL = `${API_V1_BASE}/admin-dropshipper-plans`;

const TABS = [
  { id: 'plans', label: 'Plans', icon: Crown },
  { id: 'top-ups', label: 'Top-Up Packs', icon: PackagePlus },
  { id: 'commission', label: 'Commission Settings', icon: Percent },
  { id: 'revenue', label: 'Revenue & Subscriptions', icon: IndianRupee },
];

const EXAMPLE_AMOUNTS = [1000, 5000, 10000, 25000];

const formatCurrency = (amount) =>
  `₹${Number(amount || 0).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
  })}`;

const formatDate = (dateString) => {
  if (!dateString) return '—';
  try {
    return new Date(dateString).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '—';
  }
};

export default function AdminDropshipperPlansManagement() {
  const [activeTab, setActiveTab] = useState('plans');

  // Data state
  const [plans, setPlans] = useState([]);
  const [topUps, setTopUps] = useState([]);
  const [commissionPct, setCommissionPct] = useState(0);
  const [commissionInput, setCommissionInput] = useState('0');
  const [exampleAmount, setExampleAmount] = useState(1000);
  const [revenueData, setRevenueData] = useState({
    kpis: {
      totalRevenue: 0,
      planRevenue: 0,
      topUpRevenue: 0,
      withdrawalCommissionRevenue: 0,
      activeShops: 0,
      activeSubscriptions: 0,
    },
    subscriptions: [],
    commissionLedger: [],
  });

  // Loading & action state
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingCommission, setSavingCommission] = useState(false);

  // Plan modal state
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [planSubmitting, setPlanSubmitting] = useState(false);

  // Top-up modal state
  const [topUpModalOpen, setTopUpModalOpen] = useState(false);
  const [editingTopUp, setEditingTopUp] = useState(null);
  const [topUpSubmitting, setTopUpSubmitting] = useState(false);

  const getHeaders = useCallback(async () => {
    const token = await resolveAdminAuthToken();
    if (!token) return null;
    return { Authorization: `Bearer ${token}` };
  }, []);

  const fetchAll = useCallback(
    async (isManual = false) => {
      try {
        if (isManual) setRefreshing(true);
        else setLoading(true);

        const headers = await getHeaders();
        if (!headers) {
          toast.error('Admin authentication required');
          return;
        }

        const [plansRes, topUpsRes, commissionRes, revenueRes] = await Promise.all([
          axios.get(`${BASE_URL}/plans`, { headers }),
          axios.get(`${BASE_URL}/top-ups`, { headers }),
          axios.get(`${BASE_URL}/commission-settings`, { headers }),
          axios.get(`${BASE_URL}/revenue`, { headers }),
        ]);

        if (plansRes.data?.success !== false) {
          setPlans(plansRes.data?.plans || plansRes.data?.data || []);
        }
        if (topUpsRes.data?.success !== false) {
          setTopUps(
            topUpsRes.data?.topUps ||
              topUpsRes.data?.topUpPacks ||
              topUpsRes.data?.data ||
              []
          );
        }
        if (commissionRes.data?.success !== false) {
          const pct =
            commissionRes.data?.dropshipperWithdrawalCommissionPct ??
            commissionRes.data?.settings?.dropshipperWithdrawalCommissionPct ??
            commissionRes.data?.data?.dropshipperWithdrawalCommissionPct ??
            0;
          const numericPct = Number(pct) || 0;
          setCommissionPct(numericPct);
          setCommissionInput(String(numericPct));
        }
        if (revenueRes.data?.success !== false) {
          setRevenueData({
            kpis: {
              totalRevenue: revenueRes.data?.kpis?.totalRevenue ?? 0,
              planRevenue: revenueRes.data?.kpis?.planRevenue ?? 0,
              topUpRevenue: revenueRes.data?.kpis?.topUpRevenue ?? 0,
              withdrawalCommissionRevenue:
                revenueRes.data?.kpis?.withdrawalCommissionRevenue ?? 0,
              activeShops: revenueRes.data?.kpis?.activeShops ?? 0,
              activeSubscriptions: revenueRes.data?.kpis?.activeSubscriptions ?? 0,
            },
            subscriptions: revenueRes.data?.subscriptions || [],
            commissionLedger: revenueRes.data?.commissionLedger || [],
          });
        }
      } catch (err) {
        console.error('Failed to load dropshipper plans module:', err);
        toast.error(
          err.response?.data?.message || 'Failed to load dropshipper plans data'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [getHeaders]
  );

  useEffect(() => {
    Promise.resolve().then(() => fetchAll(false));
  }, [fetchAll]);

  // --- Plans CRUD ---
  const handleSavePlan = async (payload) => {
    try {
      setPlanSubmitting(true);
      const headers = await getHeaders();
      if (!headers) return;

      if (editingPlan?.id) {
        const res = await axios.put(`${BASE_URL}/plans/${editingPlan.id}`, payload, {
          headers,
        });
        toast.success(res.data?.message || 'Plan updated successfully');
      } else {
        const res = await axios.post(`${BASE_URL}/plans`, payload, { headers });
        toast.success(res.data?.message || 'Plan created successfully');
      }
      setPlanModalOpen(false);
      setEditingPlan(null);
      fetchAll(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save plan');
    } finally {
      setPlanSubmitting(false);
    }
  };

  const handleTogglePlan = async (plan) => {
    try {
      const headers = await getHeaders();
      if (!headers) return;
      const res = await axios.patch(
        `${BASE_URL}/plans/${plan.id}/toggle`,
        {},
        { headers }
      );
      toast.success(
        res.data?.message ||
          `Plan "${plan.name}" ${plan.isActive ? 'deactivated' : 'activated'}`
      );
      fetchAll(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to toggle plan status');
    }
  };

  const handleDeletePlan = async (plan) => {
    const confirmed = await confirmAction({
      title: `Delete "${plan.name}"?`,
      text: 'This action cannot be undone. Existing subscriptions will remain unaffected only if handled by backend constraints.',
      confirmButtonText: 'Yes, delete plan',
      cancelButtonText: 'Cancel',
      icon: 'warning',
      danger: true,
    });
    if (!confirmed) return;

    try {
      const headers = await getHeaders();
      if (!headers) return;
      const res = await axios.delete(`${BASE_URL}/plans/${plan.id}`, { headers });
      toast.success(res.data?.message || 'Plan deleted successfully');
      fetchAll(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete plan');
    }
  };

  // --- Top-Ups CRUD ---
  const handleSaveTopUp = async (payload) => {
    try {
      setTopUpSubmitting(true);
      const headers = await getHeaders();
      if (!headers) return;

      if (editingTopUp?.id) {
        const res = await axios.put(
          `${BASE_URL}/top-ups/${editingTopUp.id}`,
          payload,
          { headers }
        );
        toast.success(res.data?.message || 'Top-up pack updated successfully');
      } else {
        const res = await axios.post(`${BASE_URL}/top-ups`, payload, { headers });
        toast.success(res.data?.message || 'Top-up pack created successfully');
      }
      setTopUpModalOpen(false);
      setEditingTopUp(null);
      fetchAll(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save top-up pack');
    } finally {
      setTopUpSubmitting(false);
    }
  };

  const handleToggleTopUp = async (pack) => {
    try {
      const headers = await getHeaders();
      if (!headers) return;
      const res = await axios.patch(
        `${BASE_URL}/top-ups/${pack.id}/toggle`,
        {},
        { headers }
      );
      toast.success(
        res.data?.message ||
          `Top-up pack "${pack.name}" ${pack.isActive ? 'deactivated' : 'activated'}`
      );
      fetchAll(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to toggle top-up status');
    }
  };

  // --- Commission Settings ---
  const handleSaveCommission = async (e) => {
    e.preventDefault();
    const numericVal = Number(commissionInput);
    if (
      commissionInput === '' ||
      Number.isNaN(numericVal) ||
      numericVal < 0 ||
      numericVal > 50
    ) {
      toast.error('Commission percentage must be between 0% and 50%');
      return;
    }

    try {
      setSavingCommission(true);
      const headers = await getHeaders();
      if (!headers) return;
      const res = await axios.put(
        `${BASE_URL}/commission-settings`,
        { dropshipperWithdrawalCommissionPct: numericVal },
        { headers }
      );
      setCommissionPct(numericVal);
      toast.success(
        res.data?.message || 'Global withdrawal commission updated successfully'
      );
    } catch (err) {
      toast.error(
        err.response?.data?.message || 'Failed to update commission settings'
      );
    } finally {
      setSavingCommission(false);
    }
  };

  const parsedInputPct = Math.min(50, Math.max(0, Number(commissionInput) || 0));
  const exampleFee = (Number(exampleAmount || 0) * parsedInputPct) / 100;
  const exampleNet = Math.max(0, Number(exampleAmount || 0) - exampleFee);

  const kpis = revenueData.kpis || {};

  return (
    <div className="space-y-6">
      {/* Top Toolbar: Tabs + Refresh / Contextual CTA */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-xs p-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[#b7004d] text-white shadow-xs'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.id === 'plans' && plans.length > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      isActive ? 'bg-white/20 text-white' : 'bg-gray-200 text-gray-700'
                    }`}
                  >
                    {plans.length}
                  </span>
                )}
                {tab.id === 'top-ups' && topUps.length > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      isActive ? 'bg-white/20 text-white' : 'bg-gray-200 text-gray-700'
                    }`}
                  >
                    {topUps.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fetchAll(true)}
            disabled={refreshing || loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {activeTab === 'plans' && (
            <button
              type="button"
              onClick={() => {
                setEditingPlan(null);
                setPlanModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#b7004d] hover:bg-[#990040] rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Plan
            </button>
          )}

          {activeTab === 'top-ups' && (
            <button
              type="button"
              onClick={() => {
                setEditingTopUp(null);
                setTopUpModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#b7004d] hover:bg-[#990040] rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Top-Up Pack
            </button>
          )}
        </div>
      </div>

      {/* Loading State */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-xs p-12 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-7 h-7 text-[#b7004d] animate-spin" />
          <p className="text-xs font-medium text-gray-500">
            Loading dropshipper plans & revenue data...
          </p>
        </div>
      ) : (
        <>
          {/* TAB 1: PLANS */}
          {activeTab === 'plans' && (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-xs overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-gray-900">
                    Subscription Plans
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Manage recurring tiers, product limits, and optional withdrawal commission overrides.
                  </p>
                </div>
                <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-pink-50 text-[#b7004d] border border-pink-100">
                  Global Default: {commissionPct}%
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-50/70 border-b border-gray-100">
                      <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                        Name
                      </th>
                      <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                        Billing Cycle
                      </th>
                      <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                        Price
                      </th>
                      <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                        Max Products
                      </th>
                      <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                        Withdrawal Commission
                      </th>
                      <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                        Status
                      </th>
                      <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider text-right">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {plans.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="px-6 py-12 text-center text-sm text-gray-500"
                        >
                          No dropshipper plans created yet. Click{' '}
                          <span className="font-semibold text-[#b7004d]">New Plan</span> to
                          add your first tier.
                        </td>
                      </tr>
                    ) : (
                      plans.map((plan) => {
                        const hasOverride =
                          plan.withdrawalCommissionPct !== null &&
                          plan.withdrawalCommissionPct !== undefined;
                        return (
                          <tr
                            key={plan.id}
                            className="hover:bg-gray-50/60 transition-colors"
                          >
                            <td className="px-6 py-4">
                              <div className="flex items-start gap-3">
                                <div className="w-9 h-9 rounded-xl bg-pink-50 text-[#b7004d] border border-pink-100 flex items-center justify-center shrink-0">
                                  <Crown className="w-4 h-4" />
                                </div>
                                <div>
                                  <p className="text-sm font-bold text-gray-900">
                                    {plan.name}
                                  </p>
                                  {plan.description && (
                                    <p className="text-xs text-gray-500 mt-0.5 max-w-xs truncate">
                                      {plan.description}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="px-6 py-4">
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                                  plan.billingCycle === 'YEARLY'
                                    ? 'bg-indigo-50 text-indigo-700 border-indigo-100'
                                    : 'bg-sky-50 text-sky-700 border-sky-100'
                                }`}
                              >
                                {plan.billingCycle || 'MONTHLY'}
                              </span>
                            </td>
                            <td className="px-6 py-4 text-sm font-bold text-gray-900">
                              {formatCurrency(plan.price)}
                            </td>
                            <td className="px-6 py-4 text-sm font-semibold text-gray-700">
                              {Number(plan.maxProducts || 0).toLocaleString('en-IN')}
                            </td>
                            <td className="px-6 py-4">
                              {hasOverride ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                                  {plan.withdrawalCommissionPct}% Override
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-gray-100 text-gray-600 border border-gray-200">
                                  Global Default ({commissionPct}%)
                                </span>
                              )}
                            </td>
                            <td className="px-6 py-4">
                              <button
                                type="button"
                                onClick={() => handleTogglePlan(plan)}
                                className={`inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                                  plan.isActive
                                    ? 'text-emerald-700 hover:text-emerald-800'
                                    : 'text-gray-400 hover:text-gray-600'
                                }`}
                                title="Toggle active status"
                              >
                                {plan.isActive ? (
                                  <>
                                    <ToggleRight className="w-5 h-5" />
                                    Active
                                  </>
                                ) : (
                                  <>
                                    <ToggleLeft className="w-5 h-5" />
                                    Inactive
                                  </>
                                )}
                              </button>
                            </td>
                            <td className="px-6 py-4 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPlan(plan);
                                    setPlanModalOpen(true);
                                  }}
                                  className="p-2 rounded-lg text-gray-500 hover:text-[#b7004d] hover:bg-pink-50 transition-colors cursor-pointer"
                                  title="Edit plan"
                                >
                                  <Edit2 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeletePlan(plan)}
                                  className="p-2 rounded-lg text-gray-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                  title="Delete plan"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 2: TOP-UP PACKS */}
          {activeTab === 'top-ups' && (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-xs overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100">
                <h3 className="text-sm font-bold text-gray-900">
                  Product Quota Top-Up Packs
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  One-time packs dropshippers can buy to increase their product import limit.
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-50/70 border-b border-gray-100">
                      <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                        Name
                      </th>
                      <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                        Extra Products
                      </th>
                      <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                        Price
                      </th>
                      <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                        Status
                      </th>
                      <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider text-right">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {topUps.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-6 py-12 text-center text-sm text-gray-500"
                        >
                          No top-up packs created yet. Click{' '}
                          <span className="font-semibold text-[#b7004d]">
                            New Top-Up Pack
                          </span>{' '}
                          to add one.
                        </td>
                      </tr>
                    ) : (
                      topUps.map((pack) => (
                        <tr
                          key={pack.id}
                          className="hover:bg-gray-50/60 transition-colors"
                        >
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 border border-blue-100 flex items-center justify-center shrink-0">
                                <PackagePlus className="w-4 h-4" />
                              </div>
                              <span className="text-sm font-bold text-gray-900">
                                {pack.name}
                              </span>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-100">
                              +{Number(pack.extraProducts || 0).toLocaleString('en-IN')}{' '}
                              products
                            </span>
                          </td>
                          <td className="px-6 py-4 text-sm font-bold text-gray-900">
                            {formatCurrency(pack.price)}
                          </td>
                          <td className="px-6 py-4">
                            <button
                              type="button"
                              onClick={() => handleToggleTopUp(pack)}
                              className={`inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                                pack.isActive
                                  ? 'text-emerald-700 hover:text-emerald-800'
                                  : 'text-gray-400 hover:text-gray-600'
                              }`}
                              title="Toggle active status"
                            >
                              {pack.isActive ? (
                                <>
                                  <ToggleRight className="w-5 h-5" />
                                  Active
                                </>
                              ) : (
                                <>
                                  <ToggleLeft className="w-5 h-5" />
                                  Inactive
                                </>
                              )}
                            </button>
                          </td>
                          <td className="px-6 py-4 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTopUp(pack);
                                setTopUpModalOpen(true);
                              }}
                              className="p-2 rounded-lg text-gray-500 hover:text-[#b7004d] hover:bg-pink-50 transition-colors cursor-pointer"
                              title="Edit top-up pack"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: COMMISSION SETTINGS */}
          {activeTab === 'commission' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Settings Card */}
              <form
                onSubmit={handleSaveCommission}
                className="bg-white rounded-2xl border border-gray-100 shadow-xs p-6 space-y-5"
              >
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-xl bg-pink-50 text-[#b7004d] border border-pink-100 flex items-center justify-center shrink-0">
                    <Percent className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-gray-900">
                      Global Default Withdrawal Commission
                    </h3>
                    <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                      Applies automatically to Shopify & WooCommerce dropshippers and
                      any subscription plan without a custom withdrawal commission
                      override.
                    </p>
                  </div>
                </div>

                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-gray-700">
                      Commission Percentage (0% – 50%)
                    </label>
                    <span className="text-xs font-bold text-[#b7004d]">
                      Currently saved: {commissionPct}%
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min="0"
                      max="50"
                      step="0.5"
                      value={parsedInputPct}
                      onChange={(e) => setCommissionInput(e.target.value)}
                      className="flex-1 accent-[#b7004d] cursor-pointer"
                    />
                    <div className="relative w-28 shrink-0">
                      <input
                        type="number"
                        min="0"
                        max="50"
                        step="0.1"
                        value={commissionInput}
                        onChange={(e) => setCommissionInput(e.target.value)}
                        className="w-full pl-3 pr-7 py-2 text-sm font-bold text-gray-900 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#b7004d]/20 focus:border-[#b7004d]"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">
                        %
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-gray-100 flex items-center justify-end">
                  <button
                    type="submit"
                    disabled={savingCommission}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#b7004d] hover:bg-[#990040] rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {savingCommission ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    Save Commission Settings
                  </button>
                </div>
              </form>

              {/* Live Example Payout Calculator */}
              <div className="bg-white rounded-2xl border border-gray-100 shadow-xs p-6 space-y-5">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100 flex items-center justify-center shrink-0">
                    <Calculator className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-gray-900">
                      Live Payout Calculator
                    </h3>
                    <p className="text-xs text-gray-500 mt-1">
                      Preview platform fee deduction and net payout at{' '}
                      <span className="font-bold text-gray-800">
                        {parsedInputPct}%
                      </span>
                      .
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <label className="block text-xs font-semibold text-gray-700">
                    Example Withdrawal Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={exampleAmount}
                    onChange={(e) => setExampleAmount(Number(e.target.value) || 0)}
                    className="w-full px-3.5 py-2.5 text-sm font-bold text-gray-900 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#b7004d]/20 focus:border-[#b7004d]"
                  />
                  <div className="flex flex-wrap gap-2 pt-1">
                    {EXAMPLE_AMOUNTS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setExampleAmount(amt)}
                        className={`px-3 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                          Number(exampleAmount) === amt
                            ? 'bg-pink-50 text-[#b7004d] border-pink-200'
                            : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                        }`}
                      >
                        {formatCurrency(amt)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl bg-gray-50 border border-gray-100 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-gray-500 font-medium">Gross Withdrawal</span>
                    <span className="font-bold text-gray-900">
                      {formatCurrency(exampleAmount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-gray-500 font-medium">
                      Platform Fee ({parsedInputPct}%)
                    </span>
                    <span className="font-bold text-rose-600">
                      -{formatCurrency(exampleFee)}
                    </span>
                  </div>
                  <div className="border-t border-gray-200 pt-2.5 flex items-center justify-between">
                    <span className="text-xs font-bold text-gray-800">
                      Net Payout to Dropshipper
                    </span>
                    <span className="text-base font-extrabold text-emerald-700">
                      {formatCurrency(exampleNet)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: REVENUE & SUBSCRIPTIONS */}
          {activeTab === 'revenue' && (
            <div className="space-y-6">
              {/* 6 KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="bg-white rounded-2xl border border-gray-100 shadow-xs p-5 flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-pink-50 text-[#b7004d] border border-pink-100 flex items-center justify-center shrink-0">
                    <TrendingUp className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-gray-500">
                      Total Monetization Revenue
                    </p>
                    <p className="text-xl font-extrabold text-gray-900 mt-0.5">
                      {formatCurrency(kpis.totalRevenue)}
                    </p>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-gray-100 shadow-xs p-5 flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-700 border border-indigo-100 flex items-center justify-center shrink-0">
                    <Crown className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-gray-500">Plan Revenue</p>
                    <p className="text-xl font-extrabold text-gray-900 mt-0.5">
                      {formatCurrency(kpis.planRevenue)}
                    </p>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-gray-100 shadow-xs p-5 flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-sky-50 text-sky-700 border border-sky-100 flex items-center justify-center shrink-0">
                    <Layers className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-gray-500">Top-Up Revenue</p>
                    <p className="text-xl font-extrabold text-gray-900 mt-0.5">
                      {formatCurrency(kpis.topUpRevenue)}
                    </p>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-gray-100 shadow-xs p-5 flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-100 flex items-center justify-center shrink-0">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-gray-500">
                      Withdrawal Commission Revenue
                    </p>
                    <p className="text-xl font-extrabold text-gray-900 mt-0.5">
                      {formatCurrency(kpis.withdrawalCommissionRevenue)}
                    </p>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-gray-100 shadow-xs p-5 flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 border border-amber-100 flex items-center justify-center shrink-0">
                    <Store className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-gray-500">Active Shops</p>
                    <p className="text-xl font-extrabold text-gray-900 mt-0.5">
                      {Number(kpis.activeShops || 0).toLocaleString('en-IN')}
                    </p>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-gray-100 shadow-xs p-5 flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-violet-50 text-violet-700 border border-violet-100 flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-gray-500">
                      Active Subscriptions
                    </p>
                    <p className="text-xl font-extrabold text-gray-900 mt-0.5">
                      {Number(kpis.activeSubscriptions || 0).toLocaleString('en-IN')}
                    </p>
                  </div>
                </div>
              </div>

              {/* Active Subscriptions Table */}
              <div className="bg-white rounded-2xl border border-gray-100 shadow-xs overflow-hidden">
                <div className="px-6 py-4 border-b border-gray-100">
                  <h3 className="text-sm font-bold text-gray-900">
                    Active Subscriptions
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Currently enrolled dropshipper stores and their billing status.
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-gray-50/70 border-b border-gray-100">
                        <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                          Shop / Dropshipper
                        </th>
                        <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                          Plan
                        </th>
                        <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                          Cycle
                        </th>
                        <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                          Price
                        </th>
                        <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                          Status
                        </th>
                        <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                          Renewal / Expiry
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {revenueData.subscriptions.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="px-6 py-10 text-center text-sm text-gray-500"
                          >
                            No active subscriptions found yet.
                          </td>
                        </tr>
                      ) : (
                        revenueData.subscriptions.map((sub, idx) => (
                          <tr
                            key={sub.id || idx}
                            className="hover:bg-gray-50/60 transition-colors"
                          >
                            <td className="px-6 py-3.5">
                              <p className="text-sm font-bold text-gray-900">
                                {sub.shopDomain ||
                                  sub.shopName ||
                                  sub.dropshipper?.shopName ||
                                  sub.dropshipperName ||
                                  '—'}
                              </p>
                              {(sub.email || sub.dropshipper?.email) && (
                                <p className="text-[11px] text-gray-500">
                                  {sub.email || sub.dropshipper?.email}
                                </p>
                              )}
                            </td>
                            <td className="px-6 py-3.5 text-sm font-semibold text-gray-800">
                              {sub.plan?.name || sub.planName || '—'}
                            </td>
                            <td className="px-6 py-3.5 text-xs font-semibold text-gray-600">
                              {sub.billingCycle || sub.plan?.billingCycle || 'MONTHLY'}
                            </td>
                            <td className="px-6 py-3.5 text-sm font-bold text-gray-900">
                              {formatCurrency(sub.price ?? sub.amount ?? sub.plan?.price)}
                            </td>
                            <td className="px-6 py-3.5">
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                                  String(sub.status || 'ACTIVE').toUpperCase() ===
                                  'ACTIVE'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-amber-50 text-amber-700 border-amber-200'
                                }`}
                              >
                                {sub.status || 'ACTIVE'}
                              </span>
                            </td>
                            <td className="px-6 py-3.5 text-xs text-gray-600">
                              {formatDate(
                                sub.currentPeriodEnd || sub.expiresAt || sub.endDate
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Platform Commission Ledger Table */}
              <div className="bg-white rounded-2xl border border-gray-100 shadow-xs overflow-hidden">
                <div className="px-6 py-4 border-b border-gray-100">
                  <h3 className="text-sm font-bold text-gray-900">
                    Platform Commission Ledger
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Audit trail of withdrawal commissions retained by the platform.
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-gray-50/70 border-b border-gray-100">
                        <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                          Date
                        </th>
                        <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                          Shop / Partner
                        </th>
                        <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                          Gross Amount
                        </th>
                        <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                          Rate
                        </th>
                        <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                          Commission Earned
                        </th>
                        <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                          Net Payout
                        </th>
                        <th className="px-6 py-3 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                          Reference
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {revenueData.commissionLedger.length === 0 ? (
                        <tr>
                          <td
                            colSpan={7}
                            className="px-6 py-10 text-center text-sm text-gray-500"
                          >
                            No commission ledger entries recorded yet.
                          </td>
                        </tr>
                      ) : (
                        revenueData.commissionLedger.map((entry, idx) => (
                          <tr
                            key={entry.id || idx}
                            className="hover:bg-gray-50/60 transition-colors"
                          >
                            <td className="px-6 py-3.5 text-xs text-gray-600">
                              {formatDate(entry.createdAt || entry.date)}
                            </td>
                            <td className="px-6 py-3.5 text-sm font-semibold text-gray-900">
                              {entry.shopDomain ||
                                entry.shopName ||
                                entry.dropshipperName ||
                                entry.partnerName ||
                                '—'}
                            </td>
                            <td className="px-6 py-3.5 text-sm text-gray-700 font-medium">
                              {formatCurrency(entry.grossAmount ?? entry.amount)}
                            </td>
                            <td className="px-6 py-3.5">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-pink-50 text-[#b7004d] border border-pink-100">
                                {entry.commissionPct ?? entry.rate ?? 0}%
                              </span>
                            </td>
                            <td className="px-6 py-3.5 text-sm font-bold text-emerald-700">
                              +{formatCurrency(entry.commissionAmount ?? entry.fee)}
                            </td>
                            <td className="px-6 py-3.5 text-sm font-semibold text-gray-900">
                              {formatCurrency(entry.netAmount ?? entry.netPayout)}
                            </td>
                            <td className="px-6 py-3.5 text-xs font-mono text-gray-500">
                              {entry.referenceId || entry.payoutId || entry.id || '—'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Modals */}
      {planModalOpen && (
        <PlanFormModal
          key={editingPlan?.id || 'new-plan'}
          isOpen={planModalOpen}
          onClose={() => {
            setPlanModalOpen(false);
            setEditingPlan(null);
          }}
          onSubmit={handleSavePlan}
          initialData={editingPlan}
          isSubmitting={planSubmitting}
          globalCommissionPct={commissionPct}
        />
      )}

      {topUpModalOpen && (
        <TopUpFormModal
          key={editingTopUp?.id || 'new-topup'}
          isOpen={topUpModalOpen}
          onClose={() => {
            setTopUpModalOpen(false);
            setEditingTopUp(null);
          }}
          onSubmit={handleSaveTopUp}
          initialData={editingTopUp}
          isSubmitting={topUpSubmitting}
        />
      )}
    </div>
  );
}
