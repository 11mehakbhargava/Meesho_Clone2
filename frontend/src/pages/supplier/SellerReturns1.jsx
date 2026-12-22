import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../../components/layout/DashboardLayout';
import LogoutConfirmDialog from '../../components/ui/LogoutConfirmDialog';
import supplierApiService, { clearAuthSession, getCurrentSupplier } from '../../services/supplierApiService';
import { auth } from '../../utils/firebase';
import { signOut } from 'firebase/auth';
import { toast } from 'sonner';
import { SUPPLIER_MENU } from './supplierNavConfig';
import {
  RotateCcw,
  RefreshCw,
  Search,
  CheckCircle2,
  Package,
  ShieldCheck,
  ArrowRight,
  X,
  FileCheck2,
  Eye,
  Camera,
  ShieldAlert,
  Image as ImageIcon,
  User,
  Truck,
  Download,
  UploadCloud
} from 'lucide-react';
import { exportReturnsToCsv } from '../../utils/csvExport';

export default function SellerReturns1({ onNavigate, embedded = false, onNavigateTab }) {
  const navigate = useNavigate();

  const handleNav = useCallback((path) => {
    if (onNavigate) onNavigate(path);
    else navigate(path);
  }, [onNavigate, navigate]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [returnOrders, setReturnOrders] = useState([]);
  const [returnStats, setReturnStats] = useState({
    totalReturns: 0,
    pendingAction: 0,
    completedReturns: 0,
    returnRate: '0%',
    returnLossAmount: 0,
  });
  const [profile, setProfile] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [selectedClaim, setSelectedClaim] = useState(null);
  const [activePhotoPreview, setActivePhotoPreview] = useState(null);
  const [disputeModalOpen, setDisputeModalOpen] = useState(false);
  const [disputeType, setDisputeType] = useState('WRONG_ITEM');
  const [disputeReason, setDisputeReason] = useState('');
  const [unboxingProof, setUnboxingProof] = useState('');
  const [disputeSubmitting, setDisputeSubmitting] = useState(false);

  // SPF Claims Hub States
  const [activeSubTab, setActiveSubTab] = useState('returns'); // 'returns' | 'spf_claims'
  const [spfClaims, setSpfClaims] = useState([]);
  const [spfStats, setSpfStats] = useState({ totalClaims: 0, underReview: 0, approved: 0, totalProtectedAmount: 0 });
  const [loadingSpf, setLoadingSpf] = useState(false);
  const [proofFiles, setProofFiles] = useState([]);
  const [proofPreviews, setProofPreviews] = useState([]);
  const [manualOrderId, setManualOrderId] = useState('');
  const [manualProductTitle, setManualProductTitle] = useState('');
  const [manualClaimAmount, setManualClaimAmount] = useState('');

  const loadReturnsData = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      const [returnsRes, profRes] = await Promise.allSettled([
        supplierApiService.fetchSupplierReturns(),
        supplierApiService.fetchSupplierProfile({ forceRefresh: isRefresh }),
      ]);

      if (returnsRes.status === 'fulfilled' && returnsRes.value) {
        const data = returnsRes.value;
        const list = data.returns || (Array.isArray(data) ? data : []);
        setReturnOrders(list);
        if (data.stats) {
          setReturnStats(data.stats);
        }
      } else {
        setReturnOrders([]);
      }

      if (profRes.status === 'fulfilled' && profRes.value) {
        setProfile(profRes.value);
      } else {
        setProfile(getCurrentSupplier());
      }

      if (isRefresh) {
        toast.success('Returns and RTO hub synchronized');
      }
    } catch (err) {
      console.error('Error loading returns:', err);
      toast.error('Failed to load return requests');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => loadReturnsData());
  }, [loadReturnsData]);

  // Load SPF Claims from PostgreSQL store_spf_claims
  const loadSpfClaims = useCallback(async () => {
    setLoadingSpf(true);
    try {
      const res = await supplierApiService.fetchSpfClaims();
      if (res && res.success) {
        setSpfClaims(Array.isArray(res.claims) ? res.claims : []);
        if (res.stats) setSpfStats(res.stats);
      }
    } catch (err) {
      console.warn('Failed to load SPF claims:', err);
    } finally {
      setLoadingSpf(false);
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => loadSpfClaims());
  }, [loadSpfClaims]);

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
      console.warn(err);
    } finally {
      clearAuthSession();
      toast.success('Logged out successfully');
      handleNav('/supplier/auth/login');
    }
  };

  const handleAcknowledgeReturn = async (returnId) => {
    setActionLoadingId(returnId);
    try {
      await supplierApiService.updateReturnStatus(returnId, 'acknowledged');
      setReturnOrders((prev) =>
        prev.map((o) =>
          o.id === returnId || o.orderId === returnId || o.returnRequestId === returnId
            ? { ...o, supplierAcknowledged: true }
            : o
        )
      );
      if (selectedClaim && (selectedClaim.id === returnId || selectedClaim.orderId === returnId || selectedClaim.returnRequestId === returnId)) {
        setSelectedClaim((prev) => (prev ? { ...prev, supplierAcknowledged: true } : null));
      }
      toast.success('Hub receipt acknowledged');
    } catch {
      toast.error('Failed to update return status');
    } finally {
      setActionLoadingId(null);
    }
  };

  const isVideoUrl = (url = '') => /\.(mp4|webm|mov|avi|mpeg|3gp)(\?|$)/i.test(String(url));

  const handleProofFilesChange = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 5) {
      toast.error('You can upload up to 5 proof files (photos/videos).');
      return;
    }
    setProofFiles(files);
    const previews = files.map((f) => ({
      url: URL.createObjectURL(f),
      isVideo: f.type?.startsWith('video/') || isVideoUrl(f.name),
      name: f.name,
    }));
    setProofPreviews(previews);
  };

  const handleDisputeSubmit = async (e) => {
    e.preventDefault();
    const resolvedOrderId = selectedClaim?.orderId || selectedClaim?.id || manualOrderId.trim();
    if (!resolvedOrderId) {
      toast.error('Please enter or select the Order ID for filing this SPF claim');
      return;
    }
    if (!disputeReason.trim()) {
      toast.error('Please enter the reason for filing this safety claim');
      return;
    }

    const targetId = selectedClaim?.returnRequestId || selectedClaim?.id || selectedClaim?.orderId || resolvedOrderId;
    setDisputeSubmitting(true);

    try {
      // 1. Upload unboxing proof photos/videos if selected
      let uploadedUrls = [];
      if (proofFiles.length > 0) {
        const uploadRes = await supplierApiService.uploadReturnProofMedia(proofFiles);
        if (uploadRes?.urls && uploadRes.urls.length > 0) {
          uploadedUrls = uploadRes.urls;
        } else {
          throw new Error('Unboxing photo/video upload failed. Please try smaller files (under 25MB).');
        }
      }
      if (unboxingProof.trim()) {
        uploadedUrls.push(unboxingProof.trim());
      }

      if (uploadedUrls.length === 0) {
        toast.error('Please attach at least 1 unboxing photo, video, or cloud proof URL for SPF protection claim.');
        setDisputeSubmitting(false);
        return;
      }

      const claimAmt = Number(selectedClaim?.totalAmount || selectedClaim?.product?.price || manualClaimAmount || 0);

      // 2. Submit dedicated SPF claim to PostgreSQL store_spf_claims
      await supplierApiService.submitSpfClaim({
        orderId: resolvedOrderId,
        returnRequestId: selectedClaim?.returnRequestId || null,
        productTitle: selectedClaim?.product?.title || manualProductTitle.trim() || 'Returned Item',
        productImage: selectedClaim?.product?.image || null,
        claimType: disputeType,
        claimAmount: claimAmt,
        description: disputeReason.trim(),
        proofUrls: uploadedUrls,
      });

      // 3. Mark return status as disputed if linked to an existing return
      const combinedReason = `[SPF Claim: ${disputeType}] ${disputeReason.trim()}${
        uploadedUrls.length > 0 ? ` | Proof: ${uploadedUrls.join(', ')}` : ''
      }`;
      if (selectedClaim) {
        await supplierApiService.updateReturnStatus(targetId, 'disputed', {
          disputeReason: combinedReason,
          claimType: 'WRONG_ITEM_SAFETY_CLAIM',
          unboxingProof: uploadedUrls.join(', '),
        }).catch(() => {});

        setReturnOrders((prev) =>
          prev.map((o) =>
            o.id === targetId || o.orderId === targetId || o.returnRequestId === targetId
              ? { ...o, rtoStatus: 'DISPUTED', orderStatus: 'DISPUTED', reason: combinedReason }
              : o
          )
        );
        setSelectedClaim((prev) => (prev ? { ...prev, rtoStatus: 'DISPUTED', orderStatus: 'DISPUTED', reason: combinedReason } : null));
      }

      toast.success('🛡️ SPF Safety Claim submitted! Trust & Safety desk is reviewing unboxing evidence (100% Compensation eligible).');
      setDisputeModalOpen(false);
      setDisputeReason('');
      setUnboxingProof('');
      setProofFiles([]);
      setProofPreviews([]);
      setManualOrderId('');
      setManualProductTitle('');
      setManualClaimAmount('');
      loadReturnsData();
      loadSpfClaims();
    } catch (err) {
      toast.error('Failed to submit SPF safety claim: ' + err.message);
    } finally {
      setDisputeSubmitting(false);
    }
  };

  const filteredReturns = returnOrders.filter((ord) => {
    const q = searchQuery.toLowerCase();
    const idMatch = (ord.orderId || ord.id || '').toLowerCase().includes(q);
    const itemMatch = (ord.product?.title || ord.items?.[0]?.product?.title || '').toLowerCase().includes(q);
    const userMatch = (ord.customer?.name || ord.user?.fullName || '').toLowerCase().includes(q);
    const reasonMatch = (ord.reason || '').toLowerCase().includes(q);
    return idMatch || itemMatch || userMatch || reasonMatch;
  });

  const supplierDisplayName = profile?.storeName || profile?.fullName || profile?.name || 'Verified Supplier';

  const handleExportReturns = () => {
    const listToExport = filteredReturns.length > 0 ? filteredReturns : returnOrders;
    if (listToExport.length === 0) {
      toast.error('No return or RTO claims to export');
      return;
    }
    const count = exportReturnsToCsv(listToExport);
    toast.success(`Exported ${count} return & RTO claim(s) to CSV spreadsheet!`);
  };

  const mainContent = (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-slate-100 shadow-sm">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-50 text-rose-700 text-xs font-bold tracking-wide uppercase mb-1">
              <RotateCcw className="w-3.5 h-3.5" />
              Reverse Logistics Hub
            </div>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              Returns & RTO Claims Hub
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Track customer return requests, courier return-to-origin (RTO) parcels, and manage reverse stock reconciliations.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Export CSV Button */}
            <button
              type="button"
              onClick={handleExportReturns}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl border border-slate-200 text-slate-700 hover:bg-slate-50 font-bold text-xs transition active:scale-95 cursor-pointer"
              title="Download reverse logistics and claim ledger in CSV / Excel format"
            >
              <Download className="w-4 h-4 text-rose-600" />
              <span className="hidden sm:inline">Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => loadReturnsData(true)}
              disabled={refreshing}
              aria-label="Refresh"
              title="Refresh"
              className="p-2.5 rounded-2xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition active:scale-95 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* 4 Metric Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-xs">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Return Claims</span>
            <p className="text-2xl font-black text-slate-900 mt-1">{loading ? '...' : (returnStats.totalReturns ?? returnOrders.length)}</p>
            <span className="text-[11px] text-slate-500">Live return incidents</span>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-amber-100 shadow-xs">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600">Pending Inspection</span>
            <p className="text-2xl font-black text-amber-700 mt-1">
              {loading ? '...' : (returnStats.pendingAction ?? returnOrders.filter((o) => ['REQUESTED', 'APPROVED'].includes(o.rtoStatus || o.orderStatus)).length)}
            </p>
            <span className="text-[11px] text-amber-600 font-medium">Awaiting return review</span>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-emerald-100 shadow-xs">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600">Reconciled / Restocked</span>
            <p className="text-2xl font-black text-emerald-700 mt-1">
              {loading ? '...' : (returnStats.completedReturns ?? returnOrders.filter((o) => ['PICKED_UP', 'REFUNDED', 'RETURNED'].includes(o.rtoStatus || o.orderStatus)).length)}
            </p>
            <span className="text-[11px] text-emerald-600 font-medium">Successfully processed</span>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-xs">
            <span className="text-[11px] font-bold uppercase tracking-wider text-purple-600">Return Rate</span>
            <p className="text-2xl font-black text-slate-900 mt-1">{loading ? '...' : (returnStats.returnRate || '0%')}</p>
            <span className="text-[11px] text-emerald-600 font-medium">Optimal platform benchmark</span>
          </div>
        </div>

        {/* Search */}
        {/* Navigation Tabs: Returns vs SPF Safety Claims */}
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3 flex-wrap">
          <button
            type="button"
            onClick={() => setActiveSubTab('returns')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer flex items-center gap-2 ${
              activeSubTab === 'returns'
                ? 'bg-[#b7004d] text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <span>Customer Returns &amp; RTOs</span>
            <span className={`px-2 py-0.5 rounded-full text-[10.5px] ${activeSubTab === 'returns' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'}`}>
              {returnOrders.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('spf_claims')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer flex items-center gap-2 ${
              activeSubTab === 'spf_claims'
                ? 'bg-purple-700 text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Supplier Protection Fund (SPF) Claims Hub</span>
            <span className={`px-2 py-0.5 rounded-full text-[10.5px] ${activeSubTab === 'spf_claims' ? 'bg-white/20 text-white' : 'bg-purple-100 text-purple-800'}`}>
              {spfClaims.length}
            </span>
          </button>
        </div>

        {activeSubTab === 'returns' ? (
          <>
            {/* Search */}
            <div className="bg-white p-4 rounded-3xl border border-slate-100 shadow-sm flex items-center justify-between">
              <div className="relative w-full max-w-sm">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search return by Order ID, item, or reason..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-11 pl-10 pr-4 text-xs font-medium rounded-2xl border border-slate-200 focus:border-rose-500 focus:ring-2 focus:ring-rose-100 outline-none transition bg-slate-50/50"
                />
              </div>
            </div>

        {/* Returns Table */}
        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
          {loading ? (
            <div className="p-8 space-y-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 bg-slate-50 rounded-2xl animate-pulse" />
              ))}
            </div>
          ) : filteredReturns.length === 0 ? (
            /* REAL EMPTY STATE */
            <div className="py-16 px-6 text-center flex flex-col items-center justify-center space-y-3">
              <div className="w-16 h-16 rounded-3xl bg-rose-50 text-rose-600 flex items-center justify-center shadow-inner">
                <FileCheck2 className="w-8 h-8 opacity-80" />
              </div>
              <div className="max-w-md">
                <h3 className="text-base font-bold text-slate-800">Zero Return & RTO Claims</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Excellent! There are currently no active return claims or RTO shipments pending for your supplier catalog.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleNav('/supplier-orders1')}
                className="mt-2 inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                <span>View Delivered Orders</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50/70 text-slate-400 font-semibold uppercase tracking-wider border-b border-slate-100">
                    <th className="py-4 px-5">Order ID & Date</th>
                    <th className="py-4 px-4">Returned Product</th>
                    <th className="py-4 px-4">Customer Reason</th>
                    <th className="py-4 px-4">Reverse AWB</th>
                    <th className="py-4 px-4">Claim Status</th>
                    <th className="py-4 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredReturns.map((ord) => {
                    const status = (ord.rtoStatus || ord.orderStatus || 'REQUESTED').toUpperCase();
                    const isProcessed = ['RETURNED', 'REFUNDED'].includes(status);
                    const isDisputed = status === 'DISPUTED';
                    const prod = ord.product || ord.items?.[0]?.product || {};
                    const displayId = String(ord.orderId || ord.id || '').slice(-8).toUpperCase();
                    const targetId = ord.returnRequestId || ord.id || ord.orderId;
                    const validProofs = (ord.proofImages || []).filter((u) => u && typeof u === 'string' && !u.startsWith('blob:'));
                    const proofCount = validProofs.length;

                    return (
                      <tr key={ord.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-4 px-5">
                          <p className="font-mono font-bold text-slate-900">#{displayId}</p>
                          <span className="text-[11px] text-slate-400">
                            {ord.createdAt ? new Date(ord.createdAt).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric'
                            }) : '—'}
                          </span>
                        </td>

                        <td className="py-4 px-4">
                          <div className="flex items-center gap-2.5">
                            {prod.image ? (
                              <img src={prod.image} alt="" className="w-10 h-10 rounded-xl object-cover border border-slate-100 shrink-0" />
                            ) : (
                              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center shrink-0">
                                <Package className="w-4 h-4" />
                              </div>
                            )}
                            <div>
                              <p className="font-bold text-slate-800 line-clamp-1 max-w-[190px]">
                                {prod.title || ord.items?.[0]?.productTitle || 'Merchandise Item'}
                              </p>
                              <span className="text-[11px] text-slate-400">
                                Qty: {prod.quantity || 1} • ₹{Number(ord.totalAmount || prod.price || 0).toLocaleString('en-IN')}
                              </span>
                            </div>
                          </div>
                        </td>

                        <td className="py-4 px-4 text-slate-600 max-w-[260px]">
                          <div className="space-y-1">
                            <p className="font-medium text-slate-800 line-clamp-2">
                              {ord.reason || ord.customerReason || 'Customer return requested'}
                            </p>
                            {ord.customer?.name && (
                              <span className="text-[10px] text-slate-400 block">
                                By: {ord.customer.name} ({ord.customer.city || 'India'})
                              </span>
                            )}
                            {proofCount > 0 ? (
                              <div className="flex items-center gap-2 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedClaim(ord)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold border border-rose-200 transition cursor-pointer"
                                >
                                  <Camera className="w-3 h-3" />
                                  <span>{proofCount} Photo{proofCount > 1 ? 's' : ''}</span>
                                </button>
                                <div className="flex items-center -space-x-1.5">
                                  {validProofs.slice(0, 3).map((img, idx) => (
                                    <img
                                      key={idx}
                                      src={img}
                                      alt="Proof thumbnail"
                                      onError={(e) => {
                                        e.currentTarget.onerror = null;
                                        e.currentTarget.style.display = 'none';
                                      }}
                                      onClick={() => {
                                        setSelectedClaim(ord);
                                        setActivePhotoPreview(img);
                                      }}
                                      className="w-6 h-6 rounded-md object-cover border-2 border-white shadow-xs cursor-pointer hover:scale-110 hover:z-10 transition"
                                    />
                                  ))}
                                </div>
                              </div>
                            ) : (
                              <span className="text-[10px] text-slate-400 italic block">
                                No proof photos (Courier RTO)
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-4 px-4">
                          <span className="font-mono text-[11px] font-semibold text-slate-700 block">
                            {ord.awb || 'RTO-PENDING'}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {ord.courier || 'Reverse Logistics'}
                          </span>
                        </td>

                        <td className="py-4 px-4">
                          <div className="flex flex-col gap-1 items-start">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                isProcessed
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : isDisputed
                                  ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                  : status.includes('REQUEST') || status.includes('PENDING')
                                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                  : 'bg-rose-50 text-rose-700 border border-rose-200'
                              }`}
                            >
                              {status}
                            </span>
                            <span className="text-[9px] font-medium text-slate-400 uppercase tracking-tight">
                              {ord.claimType === 'CUSTOMER_RETURN'
                                ? 'Customer Claim'
                                : ord.claimType === 'COURIER_CANCELLED'
                                ? 'Pre-Dispatch Cancel'
                                : 'Courier RTO'}
                            </span>
                          </div>
                        </td>

                        <td className="py-4 px-5 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedClaim(ord)}
                              title="Inspect Customer Claim & Proof Evidence"
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-xs transition cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5 text-slate-500" />
                              <span>Inspect</span>
                            </button>

                            {!isProcessed && !isDisputed ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedClaim(ord);
                                    setDisputeModalOpen(true);
                                  }}
                                  title="Wrong Item / Empty Box? File 100% SPF Compensation Claim"
                                  className="px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 font-bold text-xs transition inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <ShieldAlert className="w-3.5 h-3.5" />
                                  <span>Claim SPF</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={actionLoadingId === targetId || status !== 'RECEIVED_AT_HUB' || ord.supplierAcknowledged}
                                  onClick={() => handleAcknowledgeReturn(targetId)}
                                  className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition cursor-pointer disabled:opacity-50"
                                >
                                  {actionLoadingId === targetId ? 'Processing...' : 'Accept'}
                                </button>
                              </>
                            ) : isDisputed ? (
                              <span className="text-purple-600 font-bold text-xs inline-flex items-center gap-1 bg-purple-50 px-2 py-1 rounded-lg border border-purple-200">
                                <ShieldAlert className="w-3.5 h-3.5" /> Disputed
                              </span>
                            ) : (
                              <span className="text-emerald-600 font-bold text-xs inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Restocked
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </>
    ) : (
      /* SPF CLAIMS HUB VIEW */
      <div className="space-y-6">
        {/* SPF Summary Stat Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs space-y-1">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
              <span>Total Claims Filed</span>
              <span className="p-1.5 rounded-lg bg-purple-50 text-purple-600">🛡️</span>
            </div>
            <div className="text-2xl font-black text-slate-900">{spfStats.totalClaims || spfClaims.length}</div>
            <p className="text-[11px] text-slate-400">Wrong / Empty Box Disputes</p>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs space-y-1">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
              <span>Under Investigation</span>
              <span className="p-1.5 rounded-lg bg-amber-50 text-amber-600">⏳</span>
            </div>
            <div className="text-2xl font-black text-amber-600">
              {spfStats.underReview || spfClaims.filter(c => c.status === 'UNDER_REVIEW').length}
            </div>
            <p className="text-[11px] text-slate-400">Review SLA ~24-48 hours</p>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs space-y-1">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
              <span>Approved & Compensated</span>
              <span className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600">✅</span>
            </div>
            <div className="text-2xl font-black text-emerald-600">
              {spfStats.approved || spfClaims.filter(c => c.status === 'APPROVED').length}
            </div>
            <p className="text-[11px] text-slate-400">100% value reimbursed</p>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs space-y-1">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
              <span>Protected Amount Recovered</span>
              <span className="p-1.5 rounded-lg bg-pink-50 text-[#b7004d]">💰</span>
            </div>
            <div className="text-2xl font-black text-[#b7004d]">
              ₹{Number(spfStats.totalProtectedAmount || 0).toLocaleString('en-IN')}
            </div>
            <p className="text-[11px] text-slate-400">Directly settled to ledger</p>
          </div>
        </div>

        {/* SPF Claims List Table */}
        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-purple-600" />
                <span>SPF Protection Claims Ledger</span>
              </h3>
              <p className="text-xs text-slate-500">
                Track all submitted unboxing dispute claims with real-time status and platform compensation UTRs.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedClaim(null);
                  setDisputeModalOpen(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-xs"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>+ File New SPF Claim</span>
              </button>
              <button
                type="button"
                onClick={loadSpfClaims}
                disabled={loadingSpf}
                className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1.5 transition cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingSpf ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {loadingSpf ? (
            <div className="p-12 text-center space-y-3">
              <div className="w-8 h-8 border-3 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs font-bold text-slate-600">Loading SPF Claims from database...</p>
            </div>
          ) : spfClaims.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-purple-50 border border-purple-200 flex items-center justify-center text-2xl mx-auto">
                🛡️
              </div>
              <h4 className="text-base font-bold text-slate-800">No SPF Claims Filed Yet</h4>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                When you receive a wrong product or an empty box from a customer return, click the &quot;File SPF Dispute&quot; button in the Returns tab to submit unboxing evidence and claim 100% compensation.
              </p>
              <button
                type="button"
                onClick={() => setActiveSubTab('returns')}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs transition cursor-pointer"
              >
                View Customer Returns Table
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-bold border-b border-slate-200/80">
                  <tr>
                    <th className="py-3 px-4">Claim ID & Date</th>
                    <th className="py-3 px-4">Order & Product</th>
                    <th className="py-3 px-4">Dispute Type</th>
                    <th className="py-3 px-4">Claim Amount</th>
                    <th className="py-3 px-4">Unboxing Evidence</th>
                    <th className="py-3 px-4">Status & Resolution</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {spfClaims.map((claim) => {
                    const statusBadge =
                      claim.status === 'APPROVED'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : claim.status === 'REJECTED'
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200';

                    return (
                      <tr key={claim.id} className="hover:bg-slate-50/60 transition">
                        <td className="py-3.5 px-4">
                          <span className="font-mono font-bold text-slate-900 block">
                            #{String(claim.id).slice(-8).toUpperCase()}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {new Date(claim.createdAt).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric'
                            })}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            {claim.productImage ? (
                              <img
                                src={claim.productImage}
                                alt={claim.productTitle || 'Product'}
                                className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-base shrink-0">
                                📦
                              </div>
                            )}
                            <div className="min-w-0 max-w-xs">
                              <p className="font-bold text-slate-900 truncate">{claim.productTitle || 'Return Item'}</p>
                              <p className="text-[11px] font-mono text-slate-500">Order #{claim.orderId}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                            {claim.claimType === 'EMPTY_BOX' ? '📦 Empty Box' : claim.claimType === 'WRONG_ITEM' ? '⚠️ Wrong Item' : claim.claimType || 'Dispute'}
                          </span>
                          {claim.description && (
                            <p className="text-[11px] text-slate-500 line-clamp-1 mt-1 max-w-xs">
                              {claim.description}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-black text-slate-900">
                          ₹{Number(claim.claimAmount || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-1.5 flex-wrap max-w-xs">
                            {(() => {
                              const mediaUrls = Array.isArray(claim.proofUrls)
                                ? claim.proofUrls
                                : Array.isArray(claim.unboxingProofUrls)
                                ? claim.unboxingProofUrls
                                : [];

                              if (mediaUrls.length === 0) {
                                return <span className="text-slate-400 text-[11px]">No Media</span>;
                              }

                              return mediaUrls.map((url, i) => {
                                const isVid = isVideoUrl(url);
                                return (
                                  <button
                                    key={i}
                                    type="button"
                                    onClick={() => setActivePhotoPreview(url)}
                                    className="group relative cursor-pointer"
                                    title={isVid ? 'Click to play unboxing video' : 'Click to view full photo'}
                                  >
                                    {isVid ? (
                                      <div className="w-8 h-8 rounded-lg bg-purple-100 border border-purple-300 text-purple-700 flex items-center justify-center text-xs font-bold group-hover:ring-2 group-hover:ring-purple-400">
                                        🎬
                                      </div>
                                    ) : (
                                      <img
                                        src={url}
                                        alt={`Evidence ${i + 1}`}
                                        className="w-8 h-8 rounded-lg object-cover border border-slate-200 group-hover:ring-2 group-hover:ring-purple-400"
                                      />
                                    )}
                                  </button>
                                );
                              });
                            })()}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${statusBadge}`}>
                            <span>{claim.status === 'APPROVED' ? '✅' : claim.status === 'REJECTED' ? '❌' : '⏳'}</span>
                            <span>{claim.status}</span>
                          </span>
                          {claim.compensationUtr && (
                            <span className="block font-mono text-[10px] text-emerald-700 font-bold mt-1">
                              UTR: {claim.compensationUtr}
                            </span>
                          )}
                          {claim.reviewerNotes && (
                            <p className="text-[10px] text-slate-500 line-clamp-1 mt-0.5">
                              Note: {claim.reviewerNotes}
                            </p>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    )}

        {/* CLAIM EVIDENCE & INSPECTION MODAL */}
        {selectedClaim && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
            <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl border border-slate-100 max-h-[90vh] overflow-y-auto space-y-5 animate-in fade-in zoom-in-95 duration-150">
              {/* Modal Header */}
              <div className="flex items-start justify-between border-b border-slate-100 pb-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 text-xs font-bold mb-1">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Customer Return Claim Evidence</span>
                  </div>
                  <h3 className="text-lg font-black text-slate-900">
                    Claim #{String(selectedClaim.orderId || selectedClaim.id || '').slice(-8).toUpperCase()}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Logged on {selectedClaim.createdAt ? new Date(selectedClaim.createdAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric'
                    }) : '—'} • Status: <span className="font-bold text-slate-800">{selectedClaim.rtoStatus || selectedClaim.orderStatus}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedClaim(null)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Product & Refund Value */}
              <div className="flex items-center gap-3.5 bg-slate-50 p-4 rounded-2xl border border-slate-200/60">
                {selectedClaim.product?.image ? (
                  <img
                    src={selectedClaim.product.image}
                    alt=""
                    className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-slate-200 text-slate-400 flex items-center justify-center shrink-0">
                    <Package className="w-6 h-6" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <h4 className="font-bold text-slate-900 text-sm truncate">
                    {selectedClaim.product?.title || 'Merchandise Item'}
                  </h4>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 mt-1">
                    <span>Qty: <strong className="text-slate-800">{selectedClaim.product?.quantity || 1}</strong></span>
                    <span>Item Price: <strong className="text-slate-800">₹{Number(selectedClaim.product?.price || 0).toLocaleString('en-IN')}</strong></span>
                    <span>Total Claim Value: <strong className="text-rose-600">₹{Number(selectedClaim.totalAmount || 0).toLocaleString('en-IN')}</strong></span>
                  </div>
                </div>
              </div>

              {/* Customer & Reverse Logistics Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-2xl bg-slate-50/80 border border-slate-100 space-y-1.5">
                  <div className="flex items-center gap-1.5 font-bold text-slate-700">
                    <User className="w-3.5 h-3.5 text-slate-400" />
                    <span>Customer Details</span>
                  </div>
                  <p className="font-semibold text-slate-900">{selectedClaim.customer?.name || 'Customer'}</p>
                  <p className="text-slate-500">Phone: {selectedClaim.customer?.phone || 'N/A'}</p>
                  <p className="text-slate-500">Location: {selectedClaim.customer?.city || 'India'}, {selectedClaim.customer?.state || ''}</p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-50/80 border border-slate-100 space-y-1.5">
                  <div className="flex items-center gap-1.5 font-bold text-slate-700">
                    <Truck className="w-3.5 h-3.5 text-slate-400" />
                    <span>Reverse Logistics & AWB</span>
                  </div>
                  <p className="font-mono font-bold text-slate-900">{selectedClaim.awb || 'RTO-PENDING'}</p>
                  <p className="text-slate-500">Partner: {selectedClaim.courier || 'Delhivery Reverse Logistics'}</p>
                  <p className="text-slate-500">Claim Type: {selectedClaim.claimType || 'CUSTOMER_RETURN'}</p>
                </div>
              </div>

              {/* Customer Stated Reason */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Customer Return Reason & Remarks
                </label>
                <div className="p-4 rounded-2xl bg-rose-50/60 border border-rose-100 text-slate-800 text-xs leading-relaxed font-medium">
                  {selectedClaim.reason || selectedClaim.customerReason || 'Customer reported return request without extra remarks.'}
                </div>
              </div>

              {/* Customer Defect Proof Photos */}
              {(() => {
                const modalValidProofs = (selectedClaim.proofImages || []).filter(
                  (u) => u && typeof u === 'string' && !u.startsWith('blob:')
                );
                return (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                        <Camera className="w-3.5 h-3.5 text-rose-500" />
                        <span>Customer Defect Proof Evidence ({modalValidProofs.length})</span>
                      </label>
                      {modalValidProofs.length > 0 && (
                        <span className="text-[11px] text-slate-400">Click photo to view high-resolution</span>
                      )}
                    </div>

                    {modalValidProofs.length > 0 ? (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {modalValidProofs.map((imgUrl, idx) => (
                          <div
                            key={idx}
                            onClick={() => setActivePhotoPreview(imgUrl)}
                            className="group relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 aspect-square cursor-pointer hover:shadow-md transition"
                          >
                            <img
                              src={imgUrl}
                              alt={`Proof evidence #${idx + 1}`}
                              onError={(e) => {
                                e.currentTarget.onerror = null;
                                e.currentTarget.src = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 24 24' fill='none' stroke='%2394a3b8' stroke-width='1.5'><rect width='20' height='20' x='2' y='2' rx='4'/><circle cx='8.5' cy='8.5' r='1.5'/><path d='m21 15-5-5L5 21'/></svg>";
                              }}
                              className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                            />
                            <div className="absolute inset-0 bg-slate-950/30 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white text-xs font-bold gap-1">
                              <Eye className="w-4 h-4" />
                              <span>View Full</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-6 rounded-2xl bg-slate-50 border border-dashed border-slate-200 text-center space-y-1">
                        <ImageIcon className="w-6 h-6 text-slate-300 mx-auto" />
                        <p className="text-xs font-semibold text-slate-700">No Customer Proof Photos Attached</p>
                        <p className="text-[11px] text-slate-400 max-w-sm mx-auto">
                          This return is classified as a Courier RTO or parcel refusal at doorstep before package delivery.
                        </p>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Modal Footer Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSelectedClaim(null)}
                  className="px-4 py-2.5 rounded-2xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-bold text-xs transition cursor-pointer"
                >
                  Close
                </button>

                <div className="flex items-center gap-2">
                  {!['RETURNED', 'REFUNDED', 'DISPUTED'].includes((selectedClaim.rtoStatus || selectedClaim.orderStatus || '').toUpperCase()) && (
                    <>
                      <button
                        type="button"
                        onClick={() => setDisputeModalOpen(true)}
                        className="px-4 py-2.5 rounded-2xl bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 font-bold text-xs transition inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>Raise SPF Dispute</span>
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(actionLoadingId) || selectedClaim.rtoStatus !== 'RECEIVED_AT_HUB' || selectedClaim.supplierAcknowledged}
                        onClick={() => handleAcknowledgeReturn(selectedClaim.returnRequestId || selectedClaim.id || selectedClaim.orderId)}
                        className="px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition cursor-pointer disabled:opacity-50"
                      >
                        {actionLoadingId === (selectedClaim.returnRequestId || selectedClaim.id || selectedClaim.orderId)
                          ? 'Processing...'
                          : 'Accept & Restock Item'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SPF DISPUTE MODAL */}
        {disputeModalOpen && (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
            <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 max-h-[90vh] overflow-y-auto space-y-4 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-start justify-between">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 text-xs font-bold mb-1">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Supplier Protection Fund (SPF)</span>
                  </div>
                  <h3 className="text-base font-black text-slate-900">
                    Dispute Customer Return Claim
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDisputeModalOpen(false)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-slate-500">
                Submit a safety claim if the customer returned a wrong item, counterfeit product, severely damaged piece, or an empty parcel.
              </p>

              <form onSubmit={handleDisputeSubmit} className="space-y-3.5">
                {/* Item Details & 100% Compensation Pill (or Manual Order Entry if opened from Hub) */}
                {selectedClaim ? (
                  <div className="p-3 bg-purple-50/80 border border-purple-200/80 rounded-2xl flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xl shrink-0">📦</span>
                      <div className="truncate">
                        <p className="font-bold text-xs text-slate-900 truncate">
                          {selectedClaim.product?.title || 'Returned Item'}
                        </p>
                        <p className="text-[10px] text-slate-500 font-medium">
                          Order #{String(selectedClaim.orderId || selectedClaim.id || '').slice(-8).toUpperCase()}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-[9.5px] font-bold text-purple-700 uppercase tracking-wider block">
                        Eligible Compensation
                      </span>
                      <span className="font-black text-sm text-purple-950">
                        ₹{Number(selectedClaim.totalAmount || selectedClaim.product?.price || 0).toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5 p-3 bg-purple-50/50 border border-purple-200/70 rounded-2xl">
                    {returnOrders.length > 0 && (
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 mb-1 block">
                          Quick-Select from Recent Returns (Optional)
                        </label>
                        <select
                          value=""
                          onChange={(e) => {
                            const found = returnOrders.find((r) => (r.orderId || r.id) === e.target.value);
                            if (found) {
                              setManualOrderId(found.orderId || found.id || '');
                              setManualProductTitle(found.product?.title || 'Returned Item');
                              setManualClaimAmount(String(found.totalAmount || found.product?.price || 0));
                            }
                          }}
                          className="w-full h-9 px-2.5 text-xs rounded-xl border border-slate-200 bg-white outline-none"
                        >
                          <option value="">-- Pick a return parcel or type below --</option>
                          {returnOrders.map((r) => (
                            <option key={r.id || r.orderId} value={r.orderId || r.id}>
                              #{String(r.orderId || r.id).slice(-8).toUpperCase()} — {r.product?.title || 'Item'} (₹{r.totalAmount || 0})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 mb-1 block">Order ID *</label>
                        <input
                          type="text"
                          required
                          value={manualOrderId}
                          onChange={(e) => setManualOrderId(e.target.value)}
                          placeholder="Order ID"
                          className="w-full h-9 px-2.5 text-xs rounded-xl border border-slate-200 bg-white outline-none focus:border-purple-500"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 mb-1 block">Claim Amount (₹) *</label>
                        <input
                          type="number"
                          min="1"
                          required
                          value={manualClaimAmount}
                          onChange={(e) => setManualClaimAmount(e.target.value)}
                          placeholder="e.g. 499"
                          className="w-full h-9 px-2.5 text-xs rounded-xl border border-slate-200 bg-white outline-none focus:border-purple-500"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-700 mb-1 block">Product Title</label>
                      <input
                        type="text"
                        value={manualProductTitle}
                        onChange={(e) => setManualProductTitle(e.target.value)}
                        placeholder="e.g. Cotton Printed Kurti"
                        className="w-full h-9 px-2.5 text-xs rounded-xl border border-slate-200 bg-white outline-none focus:border-purple-500"
                      />
                    </div>
                  </div>
                )}

                {/* Claim Type */}
                <div>
                  <label className="text-xs font-bold text-slate-700 mb-1.5 block">
                    Claim Issue Type *
                  </label>
                  <select
                    value={disputeType}
                    onChange={(e) => setDisputeType(e.target.value)}
                    className="w-full h-10 px-3 text-xs font-bold rounded-xl border border-slate-200 bg-slate-50 outline-none focus:border-purple-500 focus:bg-white transition"
                  >
                    <option value="WRONG_ITEM">Wrong Item Received (Different item inside box)</option>
                    <option value="EMPTY_BOX">Empty Parcel Received (Outer box empty / torn seal)</option>
                    <option value="DAMAGED_USED">Damaged / Heavily Used Merchandise Returned</option>
                    <option value="COUNTERFEIT_SUBSTITUTION">Counterfeit / Fake Item Substituted</option>
                    <option value="MISSING_PARTS">Missing Critical Accessories / Blouse / Dupatta</option>
                  </select>
                </div>

                {/* Evidence Summary */}
                <div>
                  <label className="text-xs font-bold text-slate-700 mb-1.5 block">
                    Dispute Explanation &amp; Remarks *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={disputeReason}
                    onChange={(e) => setDisputeReason(e.target.value)}
                    placeholder="e.g. Received empty outer box with torn security tape; item serial number does not match original shipment..."
                    className="w-full p-3 text-xs rounded-2xl border border-slate-200 focus:border-purple-500 focus:ring-2 focus:ring-purple-100 outline-none transition"
                  />
                </div>

                {/* Unboxing Photos & Videos Direct File Upload */}
                <div>
                  <label className="text-xs font-bold text-slate-700 mb-1.5 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5 text-purple-600" />
                      <span>Upload Unboxing Evidence (Photos / Video)</span>
                    </span>
                    <span className="text-[10px] text-purple-600 font-semibold">Max 5 files</span>
                  </label>
                  <label className="flex flex-col items-center justify-center border-2 border-dashed border-purple-200 hover:border-purple-400 bg-purple-50/30 hover:bg-purple-50/60 p-4 rounded-2xl transition cursor-pointer text-center">
                    <UploadCloud className="w-6 h-6 text-purple-600 mb-1" />
                    <span className="text-xs font-bold text-slate-700">Click to upload photos / video</span>
                    <span className="text-[10px] text-slate-500">Unboxing proof, parcel barcode, outer damage &amp; box contents</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*,video/*"
                      onChange={handleProofFilesChange}
                      className="hidden"
                    />
                  </label>

                  {/* Previews */}
                  {proofPreviews.length > 0 && (
                    <div className="flex items-center gap-2 mt-2 overflow-x-auto py-1">
                      {proofPreviews.map((preview, pIdx) => {
                        const previewUrl = typeof preview === 'string' ? preview : preview.url;
                        const previewIsVideo = typeof preview === 'object' ? preview.isVideo : isVideoUrl(previewUrl);
                        return (
                          <div key={pIdx} className="w-14 h-14 rounded-xl border border-slate-200 overflow-hidden shrink-0 relative shadow-2xs bg-slate-100 flex items-center justify-center">
                            {previewIsVideo ? (
                              <video src={previewUrl} className="w-full h-full object-cover" muted />
                            ) : (
                              <img src={previewUrl} alt="Proof" className="w-full h-full object-cover" />
                            )}
                          </div>
                        );
                      })}
                      <span className="text-[11px] font-bold text-emerald-700 shrink-0">✓ {proofFiles.length} file(s) attached</span>
                    </div>
                  )}
                </div>

                {/* Unboxing Video / Photo Link (Optional fallback) */}
                <div>
                  <label className="text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                    <span>Or Cloud Proof URL (Optional)</span>
                    <span className="text-[10px] text-slate-400 font-semibold">Drive / Imgur / YouTube link</span>
                  </label>
                  <input
                    type="url"
                    value={unboxingProof}
                    onChange={(e) => setUnboxingProof(e.target.value)}
                    placeholder="https://drive.google.com/... or https://imgur.com/..."
                    className="w-full h-9 px-3 text-xs rounded-xl border border-slate-200 focus:border-purple-500 focus:ring-2 focus:ring-purple-100 outline-none transition"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    Upload unboxing video or parcel photos within 72 hrs of delivery to claim 100% Safety Compensation.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setDisputeModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50 transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={disputeSubmitting || !disputeReason.trim()}
                    className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs transition cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    {disputeSubmitting ? 'Submitting...' : 'Submit Safety Claim'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* PHOTO LIGHTBOX PREVIEW */}
        {activePhotoPreview && (
          <div
            onClick={() => setActivePhotoPreview(null)}
            className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm cursor-zoom-out animate-in fade-in duration-150"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-4xl max-h-[90vh] bg-slate-900 rounded-3xl overflow-hidden shadow-2xl flex flex-col items-center cursor-default"
            >
              <button
                type="button"
                onClick={() => setActivePhotoPreview(null)}
                className="absolute top-4 right-4 z-10 p-2.5 rounded-full bg-black/60 hover:bg-black/90 text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              {isVideoUrl(activePhotoPreview) ? (
                <video
                  src={activePhotoPreview}
                  controls
                  autoPlay
                  className="max-h-[80vh] w-auto rounded-2xl bg-black"
                />
              ) : (
                <img
                  src={activePhotoPreview}
                  alt="High-resolution unboxing or defect proof"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300' viewBox='0 0 24 24' fill='none' stroke='%2394a3b8' stroke-width='1.5'><rect width='20' height='20' x='2' y='2' rx='4'/><circle cx='8.5' cy='8.5' r='1.5'/><path d='m21 15-5-5L5 21'/></svg>";
                  }}
                  className="max-h-[80vh] w-auto object-contain rounded-2xl"
                />
              )}
              <div className="p-3 text-center text-xs text-slate-300 font-medium">
                {isVideoUrl(activePhotoPreview) ? 'Unboxing Video Evidence' : 'Proof Photo Evidence'}
              </div>
            </div>
          </div>
        )}
      </div>
  );

  if (embedded) {
    return mainContent;
  }

  return (
    <DashboardLayout
      menuItems={SUPPLIER_MENU}
      activeTab="returns"
      onTabChange={handleTabChange}
      roleName="SUPPLIER"
      userName={supplierDisplayName}
      onLogout={() => setShowLogoutConfirm(true)}
    >
      {mainContent}

      <LogoutConfirmDialog
        isOpen={showLogoutConfirm}
        setIsOpen={setShowLogoutConfirm}
        roleLabel="Supplier"
        onConfirm={performLogout}
      />
    </DashboardLayout>
  );
}
