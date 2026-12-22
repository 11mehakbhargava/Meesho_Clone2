import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../../components/layout/DashboardLayout';
import LogoutConfirmDialog from '../../components/ui/LogoutConfirmDialog';
import supplierApiService, { clearAuthSession, getCurrentSupplier } from '../../services/supplierApiService';
import { auth } from '../../utils/firebase';
import { signOut } from 'firebase/auth';
import { toast } from 'sonner';
import {
  SUPPLIER_MENU,
  SUPPLIER_ROLES,
  getStoredSupplierSubRole,
  getSupplierMenuForRole,
  isTabAllowedForRole
} from './supplierNavConfig';
import {
  Banknote,
  RefreshCw,
  Search,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Building,
  ArrowUpRight,
  Download,
  Copy,
  Receipt,
  FileText,
  IndianRupee,
  X,
  XCircle
} from 'lucide-react';
import { exportSettlementsToCsv, exportGstr1ToCsv } from '../../utils/csvExport';

export default function SellerSettlements1({ onNavigate, embedded = false, onNavigateTab }) {
  const navigate = useNavigate();

  const handleNav = useCallback((path) => {
    if (onNavigate) onNavigate(path);
    else navigate(path);
  }, [onNavigate, navigate]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [financeData, setFinanceData] = useState(null);
  const [profile, setProfile] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [isSubmittingWithdraw, setIsSubmittingWithdraw] = useState(false);
  const [currentSubRole, setCurrentSubRole] = useState(getStoredSupplierSubRole);

  // Monthly GSTR-1 & HSN Tax Report States
  const [activeSubTab, setActiveSubTab] = useState('ledger'); // 'ledger' | 'gst_report'
  const [gstMonth, setGstMonth] = useState('ALL');
  const [gstReport, setGstReport] = useState(null);
  const [loadingGst, setLoadingGst] = useState(false);

  useEffect(() => {
    const handleRole = (e) => setCurrentSubRole(e?.detail || getStoredSupplierSubRole());
    window.addEventListener('supplier_subrole_changed', handleRole);
    return () => window.removeEventListener('supplier_subrole_changed', handleRole);
  }, []);

  const isAllowed = isTabAllowedForRole('finance', currentSubRole);
  const currentRoleCfg = SUPPLIER_ROLES[currentSubRole] || SUPPLIER_ROLES.OWNER;

  const loadSettlementsData = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      const [financeRes, profRes] = await Promise.allSettled([
        supplierApiService.fetchSupplierSettlements(),
        supplierApiService.fetchSupplierProfile(),
      ]);

      if (financeRes.status === 'fulfilled' && financeRes.value) {
        setFinanceData(financeRes.value);
      } else {
        setFinanceData(null);
      }

      if (profRes.status === 'fulfilled' && profRes.value) {
        setProfile(profRes.value);
      } else {
        setProfile(getCurrentSupplier());
      }

      if (isRefresh) {
        toast.success('Settlement ledger refreshed with latest database records');
      }
    } catch (err) {
      console.error('Error loading settlements:', err);
      toast.error('Failed to load settlement details');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => loadSettlementsData());
  }, [loadSettlementsData]);

  const loadGstReport = useCallback(async (targetMonth = gstMonth) => {
    try {
      setLoadingGst(true);
      const data = await supplierApiService.fetchSupplierGstReport(targetMonth);
      setGstReport(data || null);
    } catch (err) {
      console.error('Error loading GSTR-1 report:', err);
      toast.error('Failed to load GSTR-1 tax report');
    } finally {
      setLoadingGst(false);
    }
  }, [gstMonth]);

  useEffect(() => {
    if (activeSubTab === 'gst_report') {
      Promise.resolve().then(() => loadGstReport(gstMonth));
    }
  }, [activeSubTab, gstMonth, loadGstReport]);

  const handleDownloadGstr1 = () => {
    if (!gstReport || !gstReport.entries || gstReport.entries.length === 0) {
      toast.error('No taxable invoices found for selected period');
      return;
    }
    const count = exportGstr1ToCsv(gstReport, gstMonth);
    toast.success(`Exported ${count} tax invoice rows to GSTR-1 CSV!`);
  };

  const handleTabChange = (tabId) => {
    if (onNavigateTab) return onNavigateTab(tabId);
    const item = SUPPLIER_MENU.find((m) => m.id === tabId);
    if (item?.path) handleNav(item.path);
  };

  const performLogout = async () => {
    try {
      if (supplierApiService?.logoutSupplier) await supplierApiService.logoutSupplier().catch(() => {});
      if (auth) await signOut(auth).catch(() => {});
    } catch (err) {
      console.warn('Logout warning:', err);
    } finally {
      clearAuthSession();
      toast.success('Successfully logged out of Supplier portal');
      handleNav('/supplier/auth/login');
    }
  };

  const bank = financeData?.bankDetails || profile?.bankDetails || {};
  const hasBankDetails = Boolean(bank?.accountNumber && bank?.ifsc);
  const maskedAcc = bank?.accountNumber
    ? `•••• ${String(bank.accountNumber).slice(-4)}`
    : 'Bank Account Not Registered';

  const maxAvailable = Number(
    financeData?.availableWithdrawable ??
    financeData?.nextPayoutAmount ??
    financeData?.escrowBalance ??
    0
  );

  const handleWithdrawSubmit = async (e) => {
    e.preventDefault();
    const amt = parseFloat(withdrawAmount);
    if (!amt || isNaN(amt) || amt < 100) {
      toast.error('Minimum withdrawal amount is ₹100');
      return;
    }

    if (!bank?.accountNumber || !bank?.ifsc) {
      toast.error('Please register your Bank Account details first in Profile settings.');
      return;
    }

    if (amt > maxAvailable) {
      toast.error(`Requested amount exceeds available balance (₹${maxAvailable.toLocaleString('en-IN')})`);
      return;
    }

    setIsSubmittingWithdraw(true);
    try {
      const res = await supplierApiService.requestSupplierPayout(amt);
      toast.success(res?.message || `🎉 Payout request of ₹${amt.toLocaleString('en-IN')} submitted successfully!`);
      setShowWithdrawModal(false);
      setWithdrawAmount('');
      await loadSettlementsData(true);
    } catch (err) {
      console.error('Payout request error:', err);
      toast.error(err.message || 'Failed to submit payout request');
    } finally {
      setIsSubmittingWithdraw(false);
    }
  };

  const supplierDisplayName =
    profile?.storeName || profile?.fullName || profile?.name || 'Supplier Store';

  const copyToClipboard = (text, label) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    toast.success(`${label} copied to clipboard!`);
  };

  const settlementsList = financeData?.settlements || [];
  const filteredSettlements = settlementsList.filter((item) => {
    const matchesFilter =
      statusFilter === 'ALL' || item.status?.toUpperCase() === statusFilter;
    const matchesSearch =
      !searchQuery ||
      item.id?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.utrNumber?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.bankName?.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const handleExportSettlements = () => {
    const listToExport = filteredSettlements.length > 0 ? filteredSettlements : settlementsList;
    const summary = {
      walletBalance: maxAvailable,
      bankAccount: hasBankDetails
        ? `${bank.bankName || 'Verified Bank Account'} (A/C: ...${String(bank.accountNumber).slice(-4)})`
        : 'Bank Account Not Registered',
    };
    const count = exportSettlementsToCsv(listToExport, summary);
    toast.success(`Exported ${count} settlement record(s) to CSV spreadsheet!`);
  };

  const mainContent = (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
        {/* ======================================================== */}
        {/* 1. TOP HEADER BANNER */}
        {/* ======================================================== */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#1e1b4b] via-[#311042] to-[#b7004d] p-6 sm:p-8 text-white shadow-xl shadow-pink-950/10 border border-pink-700/30">
          <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-xs font-semibold tracking-wide uppercase text-pink-200">
                <Banknote className="w-3.5 h-3.5 text-pink-300" />
                <span>Financial Settlements Ledger</span>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-emerald-300 normal-case font-medium text-[11px]">T+7 Business Days</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                Settlements & Payouts 💳
              </h1>
              <p className="text-sm text-pink-100/90 leading-relaxed max-w-xl">
                Track direct NEFT/RTGS bank payouts, escrow in-transit balances, and statutory 1% TDS u/s 194-O deductions with zero commission fees.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleExportSettlements}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/20 text-white text-xs font-bold transition shadow-sm cursor-pointer active:scale-95"
                title="Download financial statement in CSV / Excel format for tax audit"
              >
                <Download className="w-4 h-4 text-pink-200" />
                <span>Export Statement</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setWithdrawAmount(maxAvailable > 0 ? String(Math.floor(maxAvailable)) : '');
                  setShowWithdrawModal(true);
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-white text-[#b7004d] hover:bg-pink-50 text-xs font-black transition shadow-lg shadow-pink-950/30 cursor-pointer active:scale-95"
              >
                <ArrowUpRight className="w-4 h-4 text-[#b7004d]" />
                <span>Withdraw to Bank</span>
              </button>

              <button
                type="button"
                onClick={() => loadSettlementsData(true)}
                disabled={refreshing}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/20 text-white text-xs font-bold transition shadow-sm cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span>{refreshing ? 'Syncing...' : 'Refresh Ledger'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* 2. STATS OVERVIEW CARDS (4 Cards) */}
        {/* ======================================================== */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Lifetime Settled */}
          <div className="p-5 rounded-3xl bg-white border border-slate-200/80 shadow-xs relative overflow-hidden flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Lifetime Settled</span>
                <div className="w-9 h-9 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                  <IndianRupee className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-black text-slate-900">
                ₹{Number(financeData?.lifetimeSettled || 0).toLocaleString('en-IN')}
              </div>
              <div className="mt-2 flex items-center gap-2 text-[11px]">
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold">
                  0% Platform Fee
                </span>
                <span className="text-slate-400">Paid to Bank</span>
              </div>
            </div>
            {Number(financeData?.totalWithdrawn || 0) > 0 && (
              <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex justify-between">
                <span>Total Withdrawn:</span>
                <span className="font-bold text-slate-700">₹{Number(financeData.totalWithdrawn).toLocaleString('en-IN')}</span>
              </div>
            )}
          </div>

          {/* Card 2: Available for Payout */}
          <div className="p-5 rounded-3xl bg-white border border-slate-200/80 shadow-xs relative overflow-hidden flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Available for Payout</span>
                <div className="w-9 h-9 rounded-2xl bg-pink-50 text-[#b7004d] flex items-center justify-center">
                  <Clock className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-black text-[#b7004d]">
                ₹{Number(financeData?.availableWithdrawable ?? financeData?.nextPayoutAmount ?? 0).toLocaleString('en-IN')}
              </div>
              <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
                <span>Cycle:</span>
                <span className="font-bold text-slate-800">{financeData?.nextPayoutDate || 'T+7 Business Days'}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setWithdrawAmount(String(Math.floor(maxAvailable)));
                setShowWithdrawModal(true);
              }}
              className="mt-3.5 w-full py-2 px-3 rounded-xl bg-[#b7004d]/10 hover:bg-[#b7004d]/20 text-[#b7004d] text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer border border-pink-200 active:scale-95"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Request Direct Payout</span>
            </button>
          </div>

          {/* Card 3: Escrow In-Transit */}
          <div className="p-5 rounded-3xl bg-white border border-slate-200/80 shadow-xs relative overflow-hidden flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Escrow In-Transit</span>
                <div className="w-9 h-9 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Receipt className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-black text-slate-900">
                ₹{Number(financeData?.escrowBalance || 0).toLocaleString('en-IN')}
              </div>
              <div className="mt-2 flex items-center gap-2 text-[11px]">
                <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-bold">
                  Dispatched Orders
                </span>
                <span className="text-slate-400">Release on Delivery</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setWithdrawAmount(String(Math.floor(maxAvailable)));
                setShowWithdrawModal(true);
              }}
              className="mt-3.5 w-full py-2 px-3 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-900 text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer border border-amber-300/40 active:scale-95"
            >
              <ArrowUpRight className="w-3.5 h-3.5 text-amber-700" />
              <span>Withdraw Escrow Balance</span>
            </button>
          </div>

          {/* Card 4: Settlement Account */}
          <div className="p-5 rounded-3xl bg-white border border-slate-200/80 shadow-xs relative overflow-hidden flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Settlement Account</span>
                <div className="w-9 h-9 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Building className="w-4 h-4" />
                </div>
              </div>
              <div className="text-sm font-black text-slate-900 truncate">
                {hasBankDetails ? (bank?.bankName || 'Verified Bank Account') : 'Bank Account Not Registered'}
              </div>
              <div className="mt-1 text-xs font-mono text-slate-600">
                {hasBankDetails ? `${maskedAcc} • ${bank.ifsc}` : 'Add bank account & IFSC in Profile'}
              </div>
              {hasBankDetails ? (
                <div className="mt-2 flex items-center gap-1 text-[11px] text-emerald-600 font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Penny-Drop Verified</span>
                </div>
              ) : (
                <div className="mt-2 flex items-center gap-1 text-[11px] text-amber-600 font-semibold">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Verification Pending Setup</span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => handleNav('/supplier-profile1')}
              className="mt-3 text-left text-[11px] font-bold text-indigo-600 hover:text-indigo-800 transition"
            >
              {hasBankDetails ? 'Change Bank ➔' : 'Register Bank Account ➔'}
            </button>
          </div>
        </div>

        {/* ======================================================== */}
        {/* SUB-NAVIGATION TABS: SETTLEMENTS LEDGER vs GSTR-1 TAX REPORT */}
        {/* ======================================================== */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => setActiveSubTab('ledger')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer flex items-center gap-2 ${
              activeSubTab === 'ledger'
                ? 'bg-[#b7004d] text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Banknote className="w-3.5 h-3.5" />
            <span>Settlements &amp; UTR Ledger</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('gst_report')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer flex items-center gap-2 ${
              activeSubTab === 'gst_report'
                ? 'bg-indigo-700 text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>🧾 GSTR-1 Monthly Tax &amp; HSN Report</span>
          </button>
        </div>

        {activeSubTab === 'ledger' ? (
          /* ======================================================== */
          /* 3. SETTLEMENTS LEDGER TABLE */
          /* ======================================================== */
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
          {/* Header & Filter Controls */}
          <div className="p-6 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-black text-slate-900 tracking-tight">Settlement Transactions</h3>
              <p className="text-xs text-slate-500 mt-0.5">Automated batch disbursement records and bank UTR logs</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Status Filter Buttons */}
              {['ALL', 'PAID', 'PROCESSING', 'REJECTED'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    statusFilter === st
                      ? 'bg-[#b7004d] text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {st === 'ALL' ? 'All Batches' : st === 'PROCESSING' ? 'Pending Approval' : st}
                </button>
              ))}

              {/* Search */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search UTR / Batch..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-hidden focus:border-[#b7004d] w-48"
                />
              </div>
            </div>
          </div>

          {/* Table */}
          {loading ? (
            <div className="p-8 space-y-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-14 bg-slate-100 animate-pulse rounded-2xl" />
              ))}
            </div>
          ) : filteredSettlements.length === 0 ? (
            <div className="p-12 text-center">
              <div className="w-14 h-14 rounded-3xl bg-pink-50 text-[#b7004d] mx-auto flex items-center justify-center mb-3">
                <Receipt className="w-7 h-7" />
              </div>
              <h4 className="text-sm font-bold text-slate-800">No Settlement Batches Found</h4>
              <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
                Settlement batches are generated automatically when customer orders are marked DELIVERED and dispatched.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50/80 text-slate-500 font-bold border-b border-slate-100">
                    <th className="py-3 px-4">Batch ID</th>
                    <th className="py-3 px-4">Cycle Date</th>
                    <th className="py-3 px-4">Orders</th>
                    <th className="py-3 px-4">Gross Sales</th>
                    <th className="py-3 px-4">TDS (1%)</th>
                    <th className="py-3 px-4">Net Remittance</th>
                    <th className="py-3 px-4">Bank & UTR</th>
                    <th className="py-3 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredSettlements.map((item, idx) => {
                    return (
                      <tr key={item.id || idx} className="hover:bg-pink-50/20 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">
                          {item.id}
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          {item.date}
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          {item.ordersCount} items
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-900">
                          ₹{Number(item.grossAmount || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4 text-rose-600 font-mono">
                          -₹{Number(item.tdsAmount || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4 font-black text-emerald-700 text-sm">
                          ₹{Number(item.netAmount || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-slate-900 font-bold">
                            {item.destinationAccount || item.bankName}
                          </div>
                          <div className="flex items-center gap-1.5 mt-1">
                            {item.status === 'PAID' ? (
                              <span className="font-mono text-[10px] font-bold bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded border border-emerald-200">
                                {item.utrNumber}
                              </span>
                            ) : (
                              <span className="font-mono text-[10px] bg-slate-100 text-slate-500 px-2 py-0.5 rounded">
                                {item.utrNumber}
                              </span>
                            )}
                            {item.utrNumber && !item.utrNumber.includes('Awaiting') && !item.utrNumber.includes('Pending') && (
                              <button
                                type="button"
                                onClick={() => copyToClipboard(item.utrNumber, 'UTR Number')}
                                className="text-slate-400 hover:text-slate-700 cursor-pointer p-0.5 rounded hover:bg-slate-100 transition"
                                title="Copy Bank UTR Number"
                              >
                                <Copy className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {(() => {
                            const isPaid = item.status === 'PAID';
                            const isRejected = item.status === 'REJECTED';
                            const isPending = item.lifecycleStage === 'PENDING';
                            const step = item.lifecycleStep || (isPaid ? 3 : isRejected ? 0 : 2);

                            return (
                              <div className="flex flex-col items-end gap-1">
                                <span
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-bold ${
                                    isPaid
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : isRejected
                                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                      : isPending
                                      ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                      : 'bg-amber-50 text-amber-700 border border-amber-200 animate-pulse'
                                  }`}
                                >
                                  {isPaid ? (
                                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                  ) : isRejected ? (
                                    <XCircle className="w-3 h-3 text-rose-600" />
                                  ) : isPending ? (
                                    <Clock className="w-3 h-3 text-indigo-600" />
                                  ) : (
                                    <RefreshCw className="w-3 h-3 text-amber-600 animate-spin" />
                                  )}
                                  {isPaid
                                    ? `Credited to ${item.destinationAccount || 'Bank'}`
                                    : isRejected
                                    ? 'Transfer Rejected'
                                    : isPending
                                    ? 'Payout Requested'
                                    : 'Processing by Bank (IMPS)'}
                                </span>

                                {!isRejected && (
                                  <div className="flex items-center gap-1 text-[9px] font-bold text-slate-400 mt-0.5">
                                    <span className={step >= 1 ? 'text-indigo-600 font-black' : 'text-slate-300'}>Requested</span>
                                    <span>➔</span>
                                    <span className={step >= 2 ? 'text-amber-600 font-black' : 'text-slate-300'}>Processing</span>
                                    <span>➔</span>
                                    <span className={step >= 3 ? 'text-emerald-600 font-black' : 'text-slate-300'}>Credited</span>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        ) : (
          /* ======================================================== */
          /* 3B. MONTHLY GSTR-1 & HSN TAX COMPLIANCE REPORT */
          /* ======================================================== */
          <div className="space-y-5">
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <FileText className="w-5 h-5 text-indigo-600" />
                  <span>GSTR-1 B2C Sales &amp; HSN Tax Register</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  GSTIN: <strong className="font-mono text-slate-800">{gstReport?.summary?.gstin || profile?.gstDetails?.gstin || 'UNREGISTERED'}</strong> • Home State: <strong className="text-slate-800">{gstReport?.summary?.supplierState || 'India'}</strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="month"
                  value={gstMonth === 'ALL' ? '' : gstMonth}
                  onChange={(e) => setGstMonth(e.target.value || 'ALL')}
                  className="h-9 px-3 text-xs font-bold rounded-xl border border-slate-200 bg-slate-50 text-slate-800 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setGstMonth('ALL')}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                    gstMonth === 'ALL'
                      ? 'bg-indigo-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  All Months
                </button>
                <button
                  type="button"
                  onClick={handleDownloadGstr1}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download GSTR-1 CSV</span>
                </button>
              </div>
            </div>

            {/* GST Tax KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Taxable Value</span>
                <p className="text-xl font-black text-slate-900 mt-1">
                  ₹{Number(gstReport?.summary?.totalTaxableValue || 0).toLocaleString('en-IN')}
                </p>
                <span className="text-[11px] text-slate-400">{gstReport?.summary?.totalInvoices || 0} Tax Invoices</span>
              </div>

              <div className="bg-white rounded-2xl p-4 border border-indigo-200/80 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">CGST + SGST (Intra)</span>
                <p className="text-xl font-black text-indigo-700 mt-1">
                  ₹{Number((gstReport?.summary?.totalCgst || 0) + (gstReport?.summary?.totalSgst || 0)).toLocaleString('en-IN')}
                </p>
                <span className="text-[11px] text-slate-400">
                  CGST ₹{Number(gstReport?.summary?.totalCgst || 0).toLocaleString('en-IN')} + SGST ₹{Number(gstReport?.summary?.totalSgst || 0).toLocaleString('en-IN')}
                </span>
              </div>

              <div className="bg-white rounded-2xl p-4 border border-purple-200/80 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-purple-600">IGST (Inter-State)</span>
                <p className="text-xl font-black text-purple-700 mt-1">
                  ₹{Number(gstReport?.summary?.totalIgst || 0).toLocaleString('en-IN')}
                </p>
                <span className="text-[11px] text-slate-400">Cross-state supply liability</span>
              </div>

              <div className="bg-white rounded-2xl p-4 border border-emerald-200/80 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600">Gross Invoice Value</span>
                <p className="text-xl font-black text-emerald-700 mt-1">
                  ₹{Number(gstReport?.summary?.grossInvoiceValue || 0).toLocaleString('en-IN')}
                </p>
                <span className="text-[11px] text-slate-400">
                  Total GST ₹{Number(gstReport?.summary?.totalGstTax || 0).toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {/* HSN Summary Pills */}
            {Array.isArray(gstReport?.hsnSummary) && gstReport.hsnSummary.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-2.5">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">HSN-Wise GSTR-1 Summary (Table 12)</h4>
                <div className="flex flex-wrap gap-2.5">
                  {gstReport.hsnSummary.map((h, i) => (
                    <div key={i} className="px-3.5 py-2 rounded-xl bg-indigo-50/60 border border-indigo-200 text-xs">
                      <span className="font-mono font-black text-indigo-900">HSN {h.hsnCode}</span>
                      <span className="mx-1.5 text-slate-400">•</span>
                      <span className="font-bold text-slate-700">{h.gstRate}% GST</span>
                      <span className="mx-1.5 text-slate-400">•</span>
                      <span className="text-slate-600">Qty: {h.qty}</span>
                      <span className="mx-1.5 text-slate-400">•</span>
                      <span className="font-black text-emerald-700">₹{Number(h.totalValue || 0).toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* GSTR-1 Invoices Table */}
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
              {loadingGst ? (
                <div className="p-12 text-center">
                  <RefreshCw className="w-7 h-7 text-indigo-600 animate-spin mx-auto mb-2" />
                  <p className="text-xs font-bold text-slate-500">Generating GSTR-1 Tax Ledger...</p>
                </div>
              ) : !gstReport?.entries || gstReport.entries.length === 0 ? (
                <div className="p-12 text-center text-xs text-slate-500">
                  No active sales invoices found for {gstMonth === 'ALL' ? 'your store' : gstMonth}. Try selecting &quot;All Months&quot;.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 uppercase font-bold tracking-wider border-b border-slate-200">
                      <tr>
                        <th className="py-3 px-4">Invoice &amp; Date</th>
                        <th className="py-3 px-4">Item &amp; HSN</th>
                        <th className="py-3 px-4">Place of Supply</th>
                        <th className="py-3 px-4">Taxable Value</th>
                        <th className="py-3 px-4">CGST / SGST / IGST</th>
                        <th className="py-3 px-4 text-right">Invoice Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {gstReport.entries.map((row, idx) => (
                        <tr key={idx} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <span className="font-mono font-bold text-slate-900 block">{row.invoiceNumber}</span>
                            <span className="text-[11px] text-slate-400">
                              {new Date(row.orderDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-bold text-slate-800 max-w-[200px] truncate">{row.productTitle}</p>
                            <span className="text-[10.5px] font-mono text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200">
                              HSN {row.hsnCode} • {row.gstRate}% GST • Qty {row.qty}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-semibold text-slate-800 block">{row.placeOfSupply}</span>
                            <span className="text-[10px] text-slate-400">{row.taxType === 'INTRA_STATE' ? 'Intra-State' : 'Inter-State'}</span>
                          </td>
                          <td className="py-3 px-4 font-bold text-slate-800">
                            ₹{Number(row.taxableValue).toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-700">
                            {row.taxType === 'INTRA_STATE'
                              ? `C: ₹${row.cgst} | S: ₹${row.sgst}`
                              : `IGST: ₹${row.igst}`}
                          </td>
                          <td className="py-3 px-4 text-right font-black text-emerald-700">
                            ₹{Number(row.grossValue).toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* 4. SETTLEMENT POLICIES & TAX INFORMATION */}
        {/* ======================================================== */}
        <div className="p-6 rounded-3xl bg-slate-50 border border-slate-200/80 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>MShoppy 0% Commission &amp; Fair Remittance Promise</span>
            </h4>
            <p className="text-xs text-slate-500 max-w-2xl">
              Payouts are transferred directly to your bank via NEFT on a T+7 Business Days cycle following delivery. In accordance with Section 194-O of the Income Tax Act, 1% TDS is deposited directly to your PAN.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleNav('/supplier-profile1')}
            className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:border-pink-300 text-slate-700 hover:text-[#b7004d] text-xs font-bold transition shrink-0 cursor-pointer"
          >
            Update Bank Details ➔
          </button>
        </div>

      {/* Payout Withdrawal Modal */}
      {showWithdrawModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl border border-slate-100 max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-pink-50 text-[#b7004d] flex items-center justify-center font-bold">
                  <ArrowUpRight className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">Request Bank Payout</h3>
                  <p className="text-[11px] text-slate-400 font-medium">Direct Transfer to Settlement Account</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowWithdrawModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleWithdrawSubmit} className="space-y-4 pt-4">
              {/* Balances Summary */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Available Balance</span>
                  <span className="text-lg font-black text-slate-900">
                    ₹{Number(maxAvailable).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="p-3 rounded-2xl bg-amber-50/60 border border-amber-100">
                  <span className="text-[10px] uppercase font-bold text-amber-700 block">Escrow In-Transit</span>
                  <span className="text-lg font-black text-amber-900">
                    ₹{Number(financeData?.escrowBalance || 0).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {/* Destination Bank Account Card */}
              <div className="p-3.5 rounded-2xl bg-indigo-50/50 border border-indigo-100 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-indigo-900 flex items-center gap-1.5">
                    <Building className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Destination Bank</span>
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      hasBankDetails
                        ? 'text-emerald-700 bg-emerald-100/70'
                        : 'text-amber-700 bg-amber-100/70'
                    }`}
                  >
                    {hasBankDetails ? 'Penny-Drop Verified' : 'Bank Account Not Registered'}
                  </span>
                </div>
                <p className="text-xs font-black text-slate-800">
                  {hasBankDetails ? (bank?.bankName || 'Verified Bank Account') : 'Bank Account Not Registered'}
                </p>
                <p className="text-[11px] font-mono text-slate-600">
                  {hasBankDetails ? `A/C: ${maskedAcc} • IFSC: ${bank.ifsc}` : 'Please register your bank account & IFSC in Profile settings.'}
                </p>
                {bank?.beneficiaryName && (
                  <p className="text-[10px] text-slate-500">Beneficiary: {bank.beneficiaryName}</p>
                )}
              </div>

              {/* Amount Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700">Withdrawal Amount (₹)</label>
                  <span className="text-[10px] text-slate-400 font-medium">Min: ₹100</span>
                </div>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-black text-slate-400">₹</span>
                  <input
                    type="number"
                    min="100"
                    max={maxAvailable > 0 ? maxAvailable : 100}
                    step="1"
                    placeholder="Enter amount (min ₹100)"
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(e.target.value)}
                    required
                    className="w-full pl-8 pr-4 py-2.5 rounded-2xl border border-slate-200 text-sm font-black text-slate-900 focus:outline-hidden focus:border-[#b7004d]"
                  />
                </div>

                {/* Quick Select Buttons */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {[500, 1000, 2000, 5000].map((amt) => {
                    if (amt > maxAvailable) return null;
                    return (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setWithdrawAmount(String(amt))}
                        className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold transition cursor-pointer"
                      >
                        ₹{amt.toLocaleString('en-IN')}
                      </button>
                    );
                  })}
                  {maxAvailable >= 100 && (
                    <button
                      type="button"
                      onClick={() => setWithdrawAmount(String(Math.floor(maxAvailable)))}
                      className="px-2.5 py-1 rounded-xl bg-pink-100 hover:bg-pink-200 text-[#b7004d] text-[10px] font-bold transition cursor-pointer"
                    >
                      Max (₹{Math.floor(maxAvailable).toLocaleString('en-IN')})
                    </button>
                  )}
                </div>
              </div>

              {/* Fee Notice */}
              <div className="p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200/80 text-[11px] text-amber-900 space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-amber-950">
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
                  <span>Admin Verification & Compliance Workflow</span>
                </div>
                <p className="text-amber-800 leading-relaxed">
                  Payout request submit hone par pehle Admin Panel par approval ke liye jayegi. Admin ke approve aur UTR disburse karte hi payment direct aapke bank account mein transfer ho jayegi.
                </p>
              </div>

              {/* Submit CTA */}
              <div className="pt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowWithdrawModal(false)}
                  disabled={isSubmittingWithdraw}
                  className="flex-1 py-2.5 rounded-2xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingWithdraw || !withdrawAmount || Number(withdrawAmount) < 100 || Number(withdrawAmount) > maxAvailable}
                  className="flex-1 py-2.5 rounded-2xl bg-[#b7004d] hover:bg-[#92003d] disabled:opacity-50 text-white text-xs font-black transition flex items-center justify-center gap-2 shadow-md shadow-pink-900/20 cursor-pointer"
                >
                  {isSubmittingWithdraw ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Submitting Request...</span>
                    </>
                  ) : (
                    <>
                      <ArrowUpRight className="w-4 h-4" />
                      <span>Submit for Admin Approval ➔</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );

  if (embedded) {
    if (!isAllowed) {
      return (
        <div className="max-w-2xl mx-auto my-10 bg-white rounded-2xl border border-rose-200 p-8 shadow-lg text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto text-2xl">
            🛡️
          </div>
          <h3 className="text-xl font-black text-slate-900">
            Access Restricted: Financial Ledger Protected
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Your role <strong className="text-slate-900 font-bold">{currentRoleCfg.label}</strong> does not have access to Financial Payouts & Bank Transfers. This section is restricted to the Store Owner (Admin).
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => onNavigateTab ? onNavigateTab('staff') : handleNav('/seller-web-dashboard1?tab=staff')}
              className="px-5 py-2.5 rounded-xl bg-[#b7004d] text-white font-bold text-xs hover:bg-[#92003d] transition cursor-pointer shadow-xs"
            >
              Open RBAC & Staff Management
            </button>
          </div>
        </div>
      );
    }
    return mainContent;
  }

  return (
    <DashboardLayout
      menuItems={getSupplierMenuForRole(currentSubRole)}
      activeTab="finance"
      onTabChange={handleTabChange}
      roleName={`SUPPLIER • ${currentRoleCfg.shortLabel}`}
      userName={supplierDisplayName}
      onLogout={() => setShowLogoutConfirm(true)}
    >
      {!isAllowed ? (
        <div className="max-w-2xl mx-auto my-10 bg-white rounded-2xl border border-rose-200 p-8 shadow-lg text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto text-2xl">
            🛡️
          </div>
          <h3 className="text-xl font-black text-slate-900">
            Access Restricted: Financial Ledger Protected
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Your role <strong className="text-slate-900 font-bold">{currentRoleCfg.label}</strong> does not have access to Financial Payouts & Bank Transfers. This section is restricted to the Store Owner (Admin).
          </p>
          <div className="pt-2 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => handleNav('/seller-web-dashboard1?tab=staff')}
              className="px-5 py-2.5 rounded-xl bg-[#b7004d] text-white font-bold text-xs hover:bg-[#92003d] transition cursor-pointer shadow-xs"
            >
              Open RBAC & Staff Management
            </button>
          </div>
        </div>
      ) : (
        mainContent
      )}

      <LogoutConfirmDialog
        isOpen={showLogoutConfirm}
        setIsOpen={setShowLogoutConfirm}
        roleLabel="Supplier"
        onConfirm={performLogout}
        title="Log out of Supplier Portal?"
        description="Are you sure you want to end your supplier session?"
        confirmText="Yes, Logout"
      />
    </DashboardLayout>
  );
}

