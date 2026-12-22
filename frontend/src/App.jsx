import AffiliateLogin from './pages/Reseller Earnings & Wallets/AffiliateLogin';
import UserLogin from './pages/customer & Reseller/UserLogin';
import React, { lazy, Suspense, useState } from 'react';
import { BrowserRouter, StaticRouter, Routes, Route, useNavigate, useLocation, Navigate } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import ErrorBoundary from './components/common/ErrorBoundary';
import { recordAffiliateClick } from './services/affiliateAuthService';

// Reseller & Fintech Pages (Shruti Branch)
import HomeUserReseller from './pages/Reseller Earnings & Wallets/HomeUserReseller';
import LoginSignup from './pages/Reseller Earnings & Wallets/LoginSignup';

// Dropshipper Hub Pages

// Customer & Reseller Shopping Pages
import HomeUserCustomer from './pages/customer & Reseller/HomeUserCustomer';
import { getAffiliateMarginFromParams } from './utils/affiliateLinkHelper';

// Supplier Hub Pages
// Seller & Supplier Portal Pages (Mehak Branch)

// Admin Panel & Auth Pages
import { LogoutPage, SupplierLogoutPage } from './pages/auth/logout';

// Standalone Logistics Hub, Courier Rider PWA & Public Tracking Portals

// Support & Ticketing Pages

const ShareEarnConfig = lazy(() => import('./pages/Reseller Earnings & Wallets/ShareEarnConfig'));
const AffiliateProgram = lazy(() => import('./pages/Reseller Earnings & Wallets/AffiliateProgram'));
const AffiliateProgramPanel = lazy(() => import('./pages/Reseller Earnings & Wallets/AffiliateProgramPanel'));
const PayoutSettings = lazy(() => import('./pages/Reseller Earnings & Wallets/PayoutSettings'));
const NotificationCenter = lazy(() => import('./pages/Reseller Earnings & Wallets/NotificationCenter'));
const EarningsDashboard1 = lazy(() => import('./pages/Reseller Earnings & Wallets/EarningsDashboard1'));
const ResellerWallet = lazy(() => import('./pages/Reseller Earnings & Wallets/ResellerWallet'));
const WithdrawEarnings = lazy(() => import('./pages/Reseller Earnings & Wallets/WithdrawEarnings'));
const ResellerReturnsLedger = lazy(() => import('./pages/Reseller Earnings & Wallets/ResellerReturnsLedger'));
const SupplierProductAccess = lazy(() => import('./pages/Reseller Earnings & Wallets/SupplierProductAccess'));
const DropshipperLogin = lazy(() => import('./pages/dropshipper/DropshipperLogin'));
const DropshipperDashboard = lazy(() => import('./pages/dropshipper/DropshipperDashboard'));
const DropshipperProfileView = lazy(() => import('./pages/dropshipper/DropshipperProfileView'));
const DropshipperKYCRegister = lazy(() => import('./pages/dropshipper/DropshipperKYCRegister'));
const DropshipperSettlementTracking = lazy(() => import('./pages/dropshipper/DropshipperSettlementTracking'));
const DropshipperRotManager = lazy(() => import('./pages/dropshipper/DropshipperRotManager'));
const DropshipperMarginConfig = lazy(() => import('./pages/dropshipper/DropshipperMarginConfig'));
const DropshipperSupportDesk = lazy(() => import('./pages/dropshipper/DropshipperSupportDesk'));
const DropshipperOrdersPush = lazy(() => import('./pages/dropshipper/DropshipperOrdersPush'));
const DropshipperIntegrations = lazy(() => import('./pages/dropshipper/DropshipperIntegrations'));
const DropshipperWholesaleCatalog = lazy(() => import('./pages/dropshipper/DropshipperWholesaleCatalog'));
const DropshipperMyShop = lazy(() => import('./pages/dropshipper/DropshipperMyShop'));
const PublicDropshipperShop = lazy(() => import('./pages/shop/PublicDropshipperShop'));
const DropshipperLandingPage = lazy(() => import('./pages/dropshipper/DropshipperLandingPage'));
const SearchCategoriesExplorer = lazy(() => import('./pages/customer & Reseller/search_categories_explorer'));
const SearchResults = lazy(() => import('./pages/customer & Reseller/search_results'));
const SareesCategoryListing = lazy(() => import('./pages/customer & Reseller/sarees_category_listing'));
const WomenWesternCategory = lazy(() => import('./pages/customer & Reseller/women_western_category'));
const ProductDetail = lazy(() => import('./pages/customer & Reseller/product_detail'));
const RatingsReviews = lazy(() => import('./pages/customer & Reseller/ratings_reviews'));
const WriteAReview = lazy(() => import('./pages/customer & Reseller/write_a_review'));
const UserWishlist = lazy(() => import('./pages/customer & Reseller/user_wishlist'));
const ShoppingCart = lazy(() => import('./pages/customer & Reseller/shopping_cart'));
const CheckoutAddressSelection = lazy(() => import('./pages/customer & Reseller/checkout_address_selection'));
const CheckoutPayment = lazy(() => import('./pages/customer & Reseller/checkout_payment'));
const UserWebDashboard1 = lazy(() => import('./pages/customer & Reseller/user_web_dashboard1'));
const CustomerOrders = lazy(() => import('./pages/customer & Reseller/CustomerOrders'));
const ReturnRequest = lazy(() => import('./pages/customer & Reseller/ReturnRequest'));
const AffiliateKYC = lazy(() => import('./pages/customer & Reseller/AffiliateKYC'));
const AffiliateKycStatus = lazy(() => import('./pages/customer & Reseller/AffiliateKycStatus'));
const InviteEarn = lazy(() => import('./pages/customer & Reseller/InviteEarn'));
const InviteLanding = lazy(() => import('./pages/customer & Reseller/InviteLanding'));
const PolicyPage = lazy(() => import('./pages/customer & Reseller/PolicyPage'));
const SellerWebDashboard1 = lazy(() => import('./pages/supplier/seller-web-dashboard1'));
const SupplierLogin = lazy(() => import('./pages/supplier/SupplierLogin'));
const SupplierLandingPage = lazy(() => import('./pages/supplier/SupplierLandingPage'));
const ForgotPassword = lazy(() => import('./pages/auth/ForgotPassword'));
const AdminLogin = lazy(() => import('./pages/admin_panel/adminLogin'));
const AdminWebPanel = lazy(() => import('./pages/admin_panel/admin_web_panel1'));
const LogisticsPortalLogin = lazy(() => import('./pages/logistics/LogisticsPortalLogin'));
const StandaloneLogisticsPanel = lazy(() => import('./pages/logistics/StandaloneLogisticsPanel'));
const RiderPortalAuth = lazy(() => import('./pages/logistics/RiderPortalAuth'));
const RiderAppDashboard = lazy(() => import('./pages/logistics/RiderAppDashboard'));
const PublicTrackingPage = lazy(() => import('./pages/logistics/PublicTrackingPage'));
const SupportCenter = lazy(() => import('./pages/Community_Social_Chat_&_Customer_Support/support_center'));
const RaiseATicket = lazy(() => import('./pages/Community_Social_Chat_&_Customer_Support/raise_a_ticket'));
const PayoutConfirmation = lazy(() => import('./pages/Reseller Earnings & Wallets/PayoutConfirmation'));

// Screen Catalog for Floating Navigator
const screenCatalog = [
  // 1. Dropshipper Portal Screens
  { path: '/dropshipper', name: 'Dropshipper Landing Page', icon: '🌐', group: 'Dropshipper' },
  { path: '/dropshipper-dashboard', name: 'Dropshipper Dashboard', icon: '📊', group: 'Dropshipper' },
  { path: '/dropshipper-shop', name: 'My Shop & Plans', icon: '🏪', group: 'Dropshipper' },
  { path: '/dropshipper-wholesale-catalog', name: 'Wholesale Sourcing Hub', icon: '📦', group: 'Dropshipper' },
  { path: '/dropshipper-orders-push', name: 'Push Customer Orders', icon: '📤', group: 'Dropshipper' },
  { path: '/dropshipper-margin-config', name: 'Margin & Price Rules', icon: '🏷️', group: 'Dropshipper' },
  { path: '/dropshipper-settlements', name: 'Settlement & Tracking', icon: '📈', group: 'Dropshipper' },
  { path: '/dropshipper-rot-manager', name: 'ROT Liability & Policy Manager', icon: '🛡️', group: 'Dropshipper' },
  { path: '/dropshipper-integrations', name: 'Store Channels & API', icon: '🔌', group: 'Dropshipper' },
  { path: '/dropshipper-support', name: 'Disputes & Support Desk', icon: '🎧', group: 'Dropshipper' },
  { path: '/dropshipper-profile', name: 'View Profile & KYC', icon: '👤', group: 'Dropshipper' },
  { path: '/dropshipper-register', name: '4-Step KYC Verification', icon: '🚀', group: 'Dropshipper' },

  // 2. Reseller & Fintech 
  { path: '/reseller-home', name: 'Reseller Home', icon: '🛍️', group: 'Reseller & Shop' },
  { path: '/dropshipper-login', name: 'Dropshipper B2B Login', icon: '🔐', group: 'Reseller & Shop' },
  { path: '/resell-earn', name: 'Resell & Earn', icon: '💰', group: 'Reseller & Shop' },
  { path: '/earnings-dashboard-1', name: 'Earnings Dashboard 1', icon: '📈', group: 'Reseller & Shop' },
  { path: '/dropshipper-register', name: 'Become Dropshipper (KYC)', icon: '🚀', group: 'Reseller & Shop' },
  { path: '/payout-confirmation', name: 'Payout Confirmation', icon: '✅', group: 'Reseller & Shop' },
  { path: '/affiliate-program', name: 'Affiliate Program', icon: '🤝', group: 'Reseller & Shop' },
  { path: '/affiliate-panel', name: 'Affiliate Panel', icon: '👑', group: 'Reseller & Shop' },
  { path: '/affiliate-kyc', name: 'Become Affiliate (KYC)', icon: '🪪', group: 'Reseller & Shop' },
  { path: '/affiliate-kyc-status', name: 'Affiliate KYC Status', icon: '⏳', group: 'Reseller & Shop' },
  { path: '/notifications', name: 'Notification Center', icon: '🔔', group: 'Reseller & Shop' },
  { path: '/login', name: 'Login / Sign Up', icon: '🔐', group: 'Reseller & Shop' },

  // 3. Customer Shopping Flow
  { path: '/user-home', name: 'User Home (Shopper)', icon: '🏠', group: 'Shopping' },
  { path: '/product', name: 'Product Detail', icon: '🏷️', group: 'Shopping' },
  { path: '/cart', name: 'Shopping Cart', icon: '🛒', group: 'Shopping' },
  { path: '/address', name: 'Checkout Address', icon: '📍', group: 'Shopping' },
  { path: '/payment', name: 'Checkout Payment', icon: '💳', group: 'Shopping' },
  { path: '/wishlist', name: 'User Wishlist', icon: '❤️', group: 'Shopping' },
  { path: '/explorer', name: 'Categories Explorer', icon: '🗂️', group: 'Shopping' },
  { path: '/search', name: 'Search Results', icon: '🔍', group: 'Shopping' },
  { path: '/sarees', name: 'Sarees Listing', icon: '🥻', group: 'Shopping' },
  { path: '/western', name: 'Women Western', icon: '👗', group: 'Shopping' },
  // { path: '/spotlight', name: 'Curated Spotlight', icon: '🌟', group: 'Shopping' },
  { path: '/flash', name: 'Flash Sale Landing', icon: '⚡', group: 'Shopping' },
  { path: '/reviews', name: 'Ratings & Reviews', icon: '⭐', group: 'Shopping' },
  { path: '/write-review', name: 'Write a Review', icon: '✍️', group: 'Shopping' },
  { path: '/user-dashboard1', name: 'User Dashboard (Live Theme)', icon: '🛍️', group: 'Shopping' },
  { path: '/invite-earn', name: 'Invite & Earn Cash', icon: '🎁', group: 'Shopping' },
  { path: '/user-dashboard1?tab=profile', name: 'Account Profile & Settings', icon: '👤', group: 'Shopping' },
  { path: '/orders', name: 'Customer My Orders', icon: '📦', group: 'Shopping' },
  { path: '/return-request', name: 'Return / Exchange Flow', icon: '🔄', group: 'Shopping' },
  { path: '/support-center', name: 'Customer Support Center', icon: '🎧', group: 'Shopping' },
  { path: '/raise-a-ticket', name: 'Raise Support Ticket', icon: '🎫', group: 'Shopping' },

  // 4. Logistics & Driver Fleet
  { path: '/logistics', name: 'Standalone Logistics Hub', icon: '🏭', group: 'Logistics' },
  { path: '/rider', name: 'Courier Boy / Rider App', icon: '🛵', group: 'Logistics' },
  { path: '/rider/register', name: 'Rider Self-Onboarding', icon: '🪪', group: 'Logistics' },
  { path: '/track', name: 'Live AWB Tracking', icon: '📍', group: 'Logistics' },

  // 5. Supplier Hub
  { path: '/supplier-inventory', name: 'Inventory Management', icon: '📦', group: 'Supplier' },
  { path: '/supplier-orders', name: 'Supplier Orders List', icon: '📑', group: 'Supplier' },
  { path: '/add-product', name: 'Add New Product', icon: '➕', group: 'Supplier' },
  { path: '/add-category', name: 'Add Category', icon: '🏷️', group: 'Supplier' },
  { path: '/supplier-profile', name: 'Supplier Profile', icon: '👤', group: 'Supplier' },
  { path: '/seller-web-dashboard1', name: 'Seller Web Dashboard (Live)', icon: '💻', group: 'Supplier' },
  { path: '/supplier-inventory1', name: 'Supplier Inventory (Live)', icon: '📦', group: 'Supplier' },
  { path: '/supplier-orders1', name: 'Supplier Orders (Live)', icon: '📑', group: 'Supplier' },
  { path: '/supplier-settlements1', name: 'Settlements & Payouts (Live)', icon: '💳', group: 'Supplier' },
  { path: '/supplier-dropship1', name: 'Dropship Fulfillment (Live)', icon: '🚚', group: 'Supplier' },
  { path: '/supplier-returns1', name: 'Returns & RTO Hub (Live)', icon: '🔄', group: 'Supplier' },
  { path: '/supplier-reviews1', name: 'Ratings & Reviews Hub (Live)', icon: '⭐', group: 'Supplier' },
  { path: '/supplier-add-product1', name: 'Add Product (Live)', icon: '➕', group: 'Supplier' },
  { path: '/supplier-kyc1', name: 'Supplier KYC Hub (Live)', icon: '🛡️', group: 'Supplier' },
  { path: '/supplier-analytics1', name: 'Sales Analytics (Live)', icon: '📊', group: 'Supplier' },
  { path: '/supplier-profile1', name: 'Supplier Profile (Live)', icon: '👤', group: 'Supplier' },
  { path: '/seller-dashboard', name: 'Seller Web Dashboard', icon: '💻', group: 'Supplier' },
  { path: '/supplier-returns', name: 'Returns, RTO & Claims Hub', icon: '🔄', group: 'Supplier' },
  { path: '/supplier-rot-ledger', name: 'Supplier ROT & Freight Ledger', icon: '🧾', group: 'Supplier' },
  { path: '/supplier', name: 'Become a Supplier (Landing)', icon: '🏬', group: 'Supplier' },
  { path: '/supplier-login', name: 'Supplier Login', icon: '🔐', group: 'Supplier' },
  { path: '/supplier-register', name: 'Supplier Registration', icon: '📝', group: 'Supplier' },

  // 6. Admin Panel & Support
  { path: '/admin-panel', name: 'Admin Web Panel', icon: '🛡️', group: 'Admin' },
  { path: '/support-center', name: 'Support Center', icon: '🎧', group: 'Support' },
  { path: '/raise-ticket', name: 'Raise A Ticket', icon: '🎫', group: 'Support' },
];

function FloatingNavigator() {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = React.useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const groups = ['All', 'Dropshipper', 'Reseller & Shop', 'Shopping', 'Logistics', 'Supplier', 'Admin'];

  const closeNavigator = React.useCallback(() => {
    setIsOpen(false);
    setSearchQuery('');
  }, []);

  // Global keyboard shortcuts: Ctrl+K / Cmd+K to toggle, Esc to close
  React.useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsOpen((prev) => {
          if (prev) setSearchQuery('');
          return !prev;
        });
      }
      if (e.key === 'Escape' && isOpen) {
        closeNavigator();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, closeNavigator]);

  // Open on custom event from bottom nav or buttons
  React.useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    window.addEventListener('open-screen-navigator', handleOpen);
    return () => window.removeEventListener('open-screen-navigator', handleOpen);
  }, []);

  // Auto-focus search input when modal opens
  React.useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 100);
    }
  }, [isOpen]);

  const q = searchQuery.trim().toLowerCase();

  // Filtered screens for current group and search query
  const filteredScreens = screenCatalog.filter((s) => {
    const matchesGroup = selectedGroup === 'All' || s.group === selectedGroup;
    if (!q) return matchesGroup;

    const matchesQuery =
      s.name.toLowerCase().includes(q) ||
      s.path.toLowerCase().includes(q) ||
      s.group.toLowerCase().includes(q);

    return matchesGroup && matchesQuery;
  });

  // Total matches across ALL groups when searching
  const totalMatchesAllGroups = q
    ? screenCatalog.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.path.toLowerCase().includes(q) ||
        s.group.toLowerCase().includes(q)
    ).length
    : screenCatalog.length;

  return (
    <>
      {/* Modal / Overlay - Opened when clicking the 'Screens' icon in the bottom nav or pressing Ctrl+K */}
      {isOpen && (
        <div
          className="fixed inset-0 z-[999998] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={closeNavigator}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-gray-950/95 backdrop-blur-xl text-white p-4 sm:p-6 rounded-t-[2rem] sm:rounded-3xl shadow-2xl border-t-2 sm:border-2 border-[#b90041] max-w-full sm:max-w-2xl w-full max-h-[88vh] flex flex-col animate-in slide-in-from-bottom sm:zoom-in-95 duration-200"
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-gray-800">
              <div className="flex items-center gap-2.5">
                <span className="flex h-3 w-3 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-pink-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-[#b90041]"></span>
                </span>
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>Screens Navigator</span>
                    <span className="text-[11px] font-semibold bg-[#b90041]/30 text-rose-300 px-2 py-0.5 rounded-full border border-[#b90041]/40">
                      {screenCatalog.length} Pages
                    </span>
                  </h3>
                  <p className="text-[10px] text-gray-400">Click any screen to navigate instantly</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline-block text-[10px] bg-gray-900 text-gray-400 px-2 py-1 rounded font-mono border border-gray-800">
                  Ctrl+K
                </span>
                <button
                  type="button"
                  onClick={closeNavigator}
                  className="w-8 h-8 rounded-full bg-gray-900 hover:bg-gray-800 text-gray-400 hover:text-white flex items-center justify-center text-sm font-bold cursor-pointer transition-colors border border-gray-800"
                  aria-label="Close Screens Navigator"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Search Input Bar with Search Icon */}
            <div className="relative mb-3">
              <div className="relative flex items-center">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-pink-400">
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2.5"
                      d="M21 21l-4.35-4.35m1.85-5.15a7 7 0 11-14 0 7 7 0 0114 0z"
                    />
                  </svg>
                </div>
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search screens... (e.g. wallet, order, driver, admin)"
                  className="w-full pl-10 pr-20 py-2.5 bg-gray-900/90 border border-gray-800 focus:border-[#b90041] focus:ring-2 focus:ring-[#b90041]/40 rounded-xl text-xs sm:text-sm text-white placeholder-gray-500 outline-none transition-all shadow-inner"
                />
                <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center gap-1.5">
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="text-gray-400 hover:text-white p-1 rounded-md text-xs cursor-pointer hover:bg-gray-800 transition-colors"
                      title="Clear search"
                    >
                      ✕
                    </button>
                  )}
                  <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md bg-gray-800 text-rose-300 border border-gray-700">
                    {filteredScreens.length}
                  </span>
                </div>
              </div>
            </div>

            {/* Filter Tabs with Live Match Counts */}
            <div className="flex gap-1.5 mb-3 overflow-x-auto pb-1 no-scrollbar">
              {groups.map((group) => {
                const count = q
                  ? screenCatalog.filter((s) => {
                    const inGroup = group === 'All' || s.group === group;
                    const matches =
                      s.name.toLowerCase().includes(q) ||
                      s.path.toLowerCase().includes(q) ||
                      s.group.toLowerCase().includes(q);
                    return inGroup && matches;
                  }).length
                  : group === 'All'
                    ? screenCatalog.length
                    : screenCatalog.filter((s) => s.group === group).length;

                const isSelected = selectedGroup === group;

                return (
                  <button
                    key={group}
                    type="button"
                    onClick={() => setSelectedGroup(group)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${isSelected
                      ? 'bg-[#b90041] text-white shadow-md shadow-pink-500/30'
                      : 'bg-gray-900 text-gray-400 hover:text-white hover:bg-gray-850'
                      }`}
                  >
                    <span>{group}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${isSelected
                        ? 'bg-white/20 text-white'
                        : 'bg-gray-800 text-gray-400'
                        }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Screen List Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-[55vh] overflow-y-auto pr-1">
              {filteredScreens.length > 0 ? (
                filteredScreens.map((screen) => {
                  const isActive = location.pathname === screen.path;
                  return (
                    <button
                      key={screen.path}
                      type="button"
                      onClick={() => {
                        navigate(screen.path);
                        closeNavigator();
                      }}
                      className={`flex flex-col gap-0.5 p-2.5 rounded-xl text-left transition-all cursor-pointer border ${isActive
                        ? 'bg-gradient-to-r from-pink-600 to-rose-600 text-white shadow-lg shadow-pink-500/30 border-rose-400 scale-[1.02]'
                        : 'bg-gray-900/90 hover:bg-gray-850 text-gray-300 hover:text-white border-gray-800/80 hover:border-gray-700'
                        }`}
                    >
                      <div className="flex items-center gap-1.5 w-full">
                        <span className="text-base shrink-0">{screen.icon}</span>
                        <span className="truncate text-xs font-bold">{screen.name}</span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-gray-400 px-0.5 mt-1">
                        <span className="truncate opacity-75">{screen.group}</span>
                        <span className="font-mono text-[9px] opacity-60 truncate max-w-[80px]">
                          {screen.path}
                        </span>
                      </div>
                    </button>
                  );
                })
              ) : selectedGroup !== 'All' && totalMatchesAllGroups > 0 ? (
                <div className="col-span-full py-6 px-3 bg-rose-950/30 border border-rose-900/50 rounded-2xl text-center">
                  <p className="text-xs font-semibold text-rose-200">
                    No screens in "{selectedGroup}" matching "{searchQuery}".
                  </p>
                  <p className="text-[11px] text-gray-400 mt-1">
                    Found {totalMatchesAllGroups} matching screen{totalMatchesAllGroups > 1 ? 's' : ''} in other categories.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSelectedGroup('All')}
                    className="mt-3 px-3.5 py-1.5 bg-[#b90041] hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-md transition-all cursor-pointer"
                  >
                    View All {totalMatchesAllGroups} Results
                  </button>
                </div>
              ) : (
                <div className="col-span-full py-8 flex flex-col items-center justify-center text-center text-gray-400">
                  <span className="text-3xl mb-2">🔍</span>
                  <p className="text-xs font-bold text-gray-200">
                    No screens found for "{searchQuery}"
                  </p>
                  <p className="text-[11px] text-gray-500 mt-1">
                    Try searching for "wallet", "orders", "driver", "admin", etc.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedGroup('All');
                    }}
                    className="mt-3 px-3.5 py-1.5 bg-gray-800 hover:bg-gray-700 text-pink-400 border border-pink-500/30 rounded-xl text-xs font-semibold transition-all cursor-pointer"
                  >
                    Clear Search & Filters
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// Router Bridge Component
function AppRoutes() {
  const navigate = useNavigate();
  const location = useLocation();

  // Real-time Referral & Affiliate Link Attribution Engine
  React.useEffect(() => {
    try {
      const searchParams = new URLSearchParams(location.search);
      const refCode = searchParams.get('ref') || searchParams.get('aff');
      const customMargin = getAffiliateMarginFromParams(searchParams);
      if (refCode && refCode.trim()) {
        const cleanRef = refCode.trim().toUpperCase();
        if (!cleanRef.startsWith('KYC-')) {
          localStorage.setItem('mshoppy_referral_code', cleanRef);
          localStorage.setItem('mshoppy_referral_timestamp', Date.now().toString());
          if (customMargin > 0) {
            localStorage.setItem('mshoppy_affiliate_margin', customMargin.toString());
          }
          recordAffiliateClick(cleanRef);
        }
      }
      // Safety cleanup: purge any non-referral KYC reference numbers from referral storage
      const savedRef = localStorage.getItem('mshoppy_referral_code');
      if (savedRef && savedRef.startsWith('KYC-')) {
        localStorage.removeItem('mshoppy_referral_code');
      }
    } catch {
      // ignore referral localStorage errors
    }
  }, [location.search]);

  // Helper navigate prop for legacy components expecting onNavigate/onBack
  const handleNav = (pathOrId) => {
    const routeMap = {
      // Customer
      'user-home': '/user-home',
      'user_home': '/user-home',
      userHome: '/user-home',
      reseller: '/reseller-home',
      home: '/user-home',
      cart: '/cart',
      wishlist: '/wishlist',
      checkout: '/address',
      address: '/address',
      payment: '/payment',
      product: '/product',
      reviews: '/reviews',
      write_review: '/write-review',
      explorer: '/explorer',
      categories: '/explorer',
      search: '/search',
      sarees: '/sarees',
      western: '/western',
      spotlight: '/spotlight',
      flash: '/flash',
      luxe: '/luxe',
      user_dashboard: '/user-dashboard1',
      'user-dashboard': '/user-dashboard1',
      '/user-dashboard': '/user-dashboard1',
      dashboard: '/user-dashboard1',
      'user-web-dashboard': '/user-dashboard1',
      userWebDashboard: '/user-dashboard1',
      'user-dashboard1': '/user-dashboard1',
      '/user-dashboard1': '/user-dashboard1',
      'user_dashboard1': '/user-dashboard1',
      userWebDashboard1: '/user-dashboard1',
      'user-web-dashboard1': '/user-dashboard1',
      '/user-web-dashboard1': '/user-dashboard1',
      users: '/user-dashboard1',
      '/users': '/user-dashboard1',
      'user-profile': '/user-dashboard1?tab=profile',
      '/user-profile': '/user-dashboard1?tab=profile',
      userProfile: '/user-dashboard1?tab=profile',
      user_profile: '/user-dashboard1?tab=profile',
      profile: '/user-dashboard1?tab=profile',
      '/profile': '/user-dashboard1?tab=profile',
      'account-profile': '/user-dashboard1?tab=profile',
      '/account-profile': '/user-dashboard1?tab=profile',
      wallet: '/user-dashboard1?tab=wallet',
      '/wallet': '/user-dashboard1?tab=wallet',
      'user-wallet': '/user-dashboard1?tab=wallet',
      '/user-wallet': '/user-dashboard1?tab=wallet',
      userWallet: '/user-dashboard1?tab=wallet',
      orders: '/orders',
      'my-orders': '/orders',
      returns: '/return-request',
      return_request: '/return-request',
      'return-request': '/return-request',

      // Reseller & Fintech
      products: '/supplier-products',
      '/products': '/supplier-products',
      'dropshipper-login': '/dropshipper-login',
      'dropshipper-dashboard': '/dropshipper-dashboard',
      'dropshipper-profile': '/dropshipper-profile',
      'view-profile': '/dropshipper-profile',
      dropshipperDashboard: '/dropshipper-dashboard',
      dropshipperLogin: '/dropshipper-login',
      'supplier-products': '/supplier-products',
      '/supplier-products': '/supplier-products',
      'supplier-product': '/supplier-products',
      supplierProducts: '/supplier-products',
      supplier_products: '/supplier-products',
      'dropshipper-products': '/dropshipper-wholesale-catalog',
      'dropshipper-wholesale-catalog': '/dropshipper-wholesale-catalog',
      'dropshipper-wholesale': '/dropshipper-wholesale-catalog',
      'wholesale-catalog': '/dropshipper-wholesale-catalog',
      wholesaleCatalog: '/dropshipper-wholesale-catalog',
      'resell-earn': '/resell-earn',
      'share-earn-config': '/share-earn-config',
      earnings: '/earnings-dashboard-1',
      '/earnings': '/earnings-dashboard-1',
      'earnings-dashboard': '/earnings-dashboard-1',
      '/earnings-dashboard': '/earnings-dashboard-1',
      earningsDashboard: '/earnings-dashboard-1',
      'earnings-dashboard-1': '/earnings-dashboard-1',
      'earnings-dashboard-2': '/earnings-dashboard-2',
      'my-wallet': '/my-wallet',
      'reseller-wallet': '/reseller-wallet',
      'reseller-returns': '/reseller-returns',
      reseller_returns: '/reseller-returns',
      resellerReturns: '/reseller-returns',
      'dropshipper-settlements': '/dropshipper-settlements',
      'dropshipper-settlement': '/dropshipper-settlements',
      'dropshipper-settlement-tracking': '/dropshipper-settlements',
      'dropshipper-tracking': '/dropshipper-settlements',
      'settlement-tracking': '/dropshipper-settlements',
      'dropshipper-rot-manager': '/dropshipper-rot-manager',
      'rot-manager': '/dropshipper-rot-manager',
      'withdraw-earnings': '/withdraw-earnings',
      'withdraw_earnings': '/withdraw-earnings',
      'payout-settings': '/payout-settings',
      'payout-confirmation': '/payout-confirmation',
      'invite-earn': '/invite-earn',
      'refer-earn': '/invite-earn',
      'affiliate-program': '/affiliate-program',
      'affiliate-panel': '/affiliate-panel',

      // Logistics
      logistics: '/logistics',
      rider: '/rider',
      track: '/track',

      // Supplier
      dashboard2: '/supplier-dashboard-2',
      dashboard1: '/supplier-dashboard-1',
      inventory: '/supplier-inventory',
      addProduct: '/add-product',
      addCategory: '/add-category',
      webDashboard: '/seller-dashboard',
      'seller-web-dashboard1': '/seller-web-dashboard1',
      '/seller-web-dashboard1': '/seller-web-dashboard1',
      'seller-dashboard1': '/seller-web-dashboard1',
      '/seller-dashboard1': '/seller-web-dashboard1',
      'supplier-inventory1': '/supplier-inventory1',
      '/supplier-inventory1': '/supplier-inventory1',
      'supplier-orders1': '/supplier-orders1',
      '/supplier-orders1': '/supplier-orders1',
      'supplier-dropship1': '/supplier-dropship1',
      '/supplier-dropship1': '/supplier-dropship1',
      'supplier-returns1': '/supplier-returns1',
      '/supplier-returns1': '/supplier-returns1',
      'supplier-reviews1': '/supplier-reviews1',
      '/supplier-reviews1': '/supplier-reviews1',
      'supplier-reviews': '/supplier-reviews1',
      'seller-reviews1': '/supplier-reviews1',
      '/seller-reviews1': '/supplier-reviews1',
      'supplier-add-product1': '/supplier-add-product1',
      '/supplier-add-product1': '/supplier-add-product1',
      'supplier-profile1': '/supplier-profile1',
      '/supplier-profile1': '/supplier-profile1',
      'seller-inventory1': '/supplier-inventory1',
      '/seller-inventory1': '/supplier-inventory1',
      'seller-orders1': '/supplier-orders1',
      '/seller-orders1': '/supplier-orders1',
      'seller-dropship1': '/supplier-dropship1',
      '/seller-dropship1': '/supplier-dropship1',
      'seller-returns1': '/supplier-returns1',
      '/seller-returns1': '/supplier-returns1',
      'seller-add-product1': '/supplier-add-product1',
      '/seller-add-product1': '/supplier-add-product1',
      'seller-profile1': '/supplier-profile1',
      '/seller-profile1': '/supplier-profile1',
      'supplier-kyc1': '/supplier-kyc1',
      '/supplier-kyc1': '/supplier-kyc1',
      'seller-kyc1': '/supplier-kyc1',
      '/seller-kyc1': '/supplier-kyc1',
      sellers: '/seller-dashboard',
      '/sellers': '/seller-dashboard',
      seller: '/seller-dashboard',
      '/seller': '/seller-dashboard',
      'seller-dashboard': '/seller-dashboard',
      '/seller-dashboard': '/seller-dashboard',
      sellerDashboard: '/seller-dashboard',
      sellersDashboard: '/seller-dashboard',
      supplier_returns: '/supplier-returns',
      'supplier-returns': '/supplier-returns',
      'supplier-rot-ledger': '/supplier-rot-ledger',
      'rot-ledger': '/supplier-rot-ledger',
      'supplier-login': '/supplier-login',
      supplierLogin: '/supplier-login',
      'supplier-register': '/supplier-register',
      supplierRegister: '/supplier-register',
      supplier: '/supplier',
      'become-supplier': '/supplier',
      'supplier-landing': '/supplier',

      // Admin & Community
      adminPanel: '/admin-panel',
      'admin-panel': '/admin-panel',
      adminPanel1: '/admin-panel',
      'admin-panel1': '/admin-panel',
      adminSupport: '/admin-panel',
      'admin-support': '/admin-panel',
      '/admin-support': '/admin-panel',
      support: '/support-center',
      '/support': '/support-center',
      admin_support: '/admin-panel',
      supportDesk: '/admin-panel',
      adminReturns: '/admin-panel',
      'admin-returns': '/admin-panel',
      admin_returns: '/admin-panel',
      'admin-rot-rules': '/admin-panel',
      'rot-rules': '/admin-panel',
      refunds: '/admin-panel',
      adminCatalog: '/admin-panel',
      campaignFlow: '/admin-panel',
      adminAnalytics: '/admin-panel',
      'admin-analytics': '/admin-panel',
      '/admin-analytics': '/admin-panel',
      analytics: '/admin-panel',
      '/analytics': '/admin-panel',
      'admin-dropshipper-kyc': '/admin-panel',
      adminDropshipperKyc: '/admin-panel',
      dropshipper: '/dropshipper',
      'dropshipper-landing': '/dropshipper',
      dropshipperLanding: '/dropshipper',
      'dropshipper-register': '/dropshipper-register',
      dropshipperRegister: '/dropshipper-register',
      'dropshipper-kyc': '/dropshipper-register',
      communityHub: '/community-hub',
      messenger: '/messenger',
      chatScreen: '/conversation',
      supportCenter: '/support-center',
      raiseTicket: '/raise-ticket',
      notifications: '/notifications',
      login: '/login',
      affiliateKyc: '/affiliate-kyc',
      'affiliate-kyc': '/affiliate-kyc',
      becomeAffiliate: '/affiliate-kyc',
      'become-affiliate': '/affiliate-kyc',
      affiliateKycStatus: '/affiliate-kyc-status',
      'affiliate-kyc-status': '/affiliate-kyc-status',
      'affiliate-status': '/affiliate-kyc-status',
    };

    const target = routeMap[pathOrId] || pathOrId;
    if (target.startsWith('/')) {
      navigate(target);
    } else {
      navigate(`/${target}`);
    }
  };

  const handleBack = () => {
    navigate(-1);
  };

  return (
    <div className="relative min-h-screen bg-[#f8f9fb] w-full max-w-full overflow-x-hidden">
      <FloatingNavigator />

      <ErrorBoundary resetKey={`${location.pathname}${location.search}`}>
      <Suspense fallback={<div role="status" className="p-6">Loading…</div>}>
      <Routes>
        {/* Reseller & Fintech Routes (Shruti Flow) */}
        <Route path="/reseller-home" element={<HomeUserReseller />} />
        <Route path="/products" element={<SupplierProductAccess onNavigate={handleNav} onBack={handleBack} />} />
        <Route path="/supplier-products" element={<SupplierProductAccess onNavigate={handleNav} onBack={handleBack} />} />
        <Route path="/dropshipper-products" element={<SupplierProductAccess onNavigate={handleNav} onBack={handleBack} />} />
        <Route path="/supplier-product" element={<SupplierProductAccess onNavigate={handleNav} onBack={handleBack} />} />
        <Route path="/share-earn-config" element={<ShareEarnConfig />} />
        <Route path="/invite-earn" element={<InviteEarn onNavigate={handleNav} onBack={handleBack} />} />
        <Route path="/refer-earn" element={<InviteEarn onNavigate={handleNav} onBack={handleBack} />} />
        <Route path="/invite/:code" element={<InviteLanding />} />
        <Route path="/invite" element={<InviteLanding />} />
        <Route path="/affiliate-program" element={<AffiliateProgram />} />
        <Route
          path="/affiliate-panel"
          element={
            <ProtectedRoute role="affiliate">
              <AffiliateProgramPanel />
            </ProtectedRoute>
          }
        />
        <Route
          element={
            <ProtectedRoute
              allowedRoles={['RESELLER', 'AFFILIATE', 'CUSTOMER', 'ADMIN']}
              redirectTo="/login"
            />
          }
        >
          <Route path="/resell-earn" element={<Navigate to="/user-dashboard1?tab=affiliate" replace />} />
          <Route path="/earnings" element={<EarningsDashboard1 onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/earnings-dashboard" element={<EarningsDashboard1 onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/earnings-dashboard-1" element={<EarningsDashboard1 onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/earnings-dashboard-2" element={<Navigate to="/earnings" replace />} />
          <Route path="/affiliate-kyc" element={<AffiliateKYC onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/become-affiliate" element={<AffiliateKYC onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/affiliate-kyc-status" element={<AffiliateKycStatus onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/affiliate-status" element={<AffiliateKycStatus onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/wallet" element={<Navigate to="/user-dashboard1?tab=wallet" replace />} />
          <Route path="/user-wallet" element={<Navigate to="/user-dashboard1?tab=wallet" replace />} />
          <Route path="/my-wallet" element={<Navigate to="/reseller-wallet" replace />} />
          <Route path="/reseller-wallet" element={<ResellerWallet />} />
          <Route path="/reseller-returns" element={<ResellerReturnsLedger onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/withdraw-earnings" element={<WithdrawEarnings />} />
          <Route path="/payout-settings" element={<PayoutSettings />} />
          <Route path="/payout-confirmation" element={<PayoutConfirmation />} />
        </Route>
        <Route 
          path="/dropshipper-settlements" 
          element={
            <ProtectedRoute role="dropshipper" requiresKyc={true} featureName="Settlement Tracking">
              <DropshipperSettlementTracking onNavigate={handleNav} onBack={handleBack} />
            </ProtectedRoute>
          } 
        />
        <Route 
          path="/dropshipper-settlement" 
          element={
            <ProtectedRoute role="dropshipper" requiresKyc={true} featureName="Settlement Tracking">
              <DropshipperSettlementTracking onNavigate={handleNav} onBack={handleBack} />
            </ProtectedRoute>
          } 
        />
        <Route 
          path="/dropshipper-settlement-tracking" 
          element={
            <ProtectedRoute role="dropshipper" requiresKyc={true} featureName="Settlement Tracking">
              <DropshipperSettlementTracking onNavigate={handleNav} onBack={handleBack} />
            </ProtectedRoute>
          } 
        />
        <Route 
          path="/dropshipper-tracking" 
          element={
            <ProtectedRoute role="dropshipper" requiresKyc={true} featureName="Settlement Tracking">
              <DropshipperSettlementTracking onNavigate={handleNav} onBack={handleBack} />
            </ProtectedRoute>
          } 
        />
        <Route 
          path="/dropshipper-rot-manager" 
          element={
            <ProtectedRoute role="dropshipper" requiresKyc={true} featureName="ROT Liability & Policy Manager">
              <DropshipperRotManager onNavigate={handleNav} onBack={handleBack} />
            </ProtectedRoute>
          } 
        />
        <Route 
          path="/rot-manager" 
          element={
            <ProtectedRoute role="dropshipper" requiresKyc={true} featureName="ROT Liability & Policy Manager">
              <DropshipperRotManager onNavigate={handleNav} onBack={handleBack} />
            </ProtectedRoute>
          } 
        />
        <Route
          path="/dropshipper-register"
          element={
            <ProtectedRoute role="dropshipper">
              <DropshipperKYCRegister onNavigate={handleNav} onBack={handleBack} />
            </ProtectedRoute>
          }
        />
        <Route path="/community-hub" element={<Navigate to="/affiliate-program" replace />} />
        <Route path="/messenger" element={<Navigate to="/support" replace />} />
        <Route path="/conversation" element={<Navigate to="/support" replace />} />
        <Route path="/notifications" element={<NotificationCenter />} />
        <Route path="/" element={<HomeUserCustomer />} />
        <Route path="/login" element={<LoginSignup />} />
        <Route path="/logout" element={<LogoutPage />} />
        
        {/* Supplier Auth Routes (Clean Nested URLs) */}
        <Route path="/supplier/auth/login" element={<SupplierLogin defaultTab="login" onNavigate={handleNav} onBack={handleBack} />} />
        <Route path="/supplier/auth/register" element={<SupplierLogin defaultTab="register" onNavigate={handleNav} onBack={handleBack} />} />
        <Route path="/supplier/login" element={<Navigate to="/supplier/auth/login" replace />} />
        <Route path="/supplier/register" element={<Navigate to="/supplier/auth/register" replace />} />
        <Route path="/supplier/auth/logout" element={<SupplierLogoutPage />} />
        <Route path="/supplier/logout" element={<Navigate to="/supplier/auth/logout" replace />} />
        <Route path="/supplier-logout" element={<Navigate to="/supplier/auth/logout" replace />} />
        <Route path="/supplier-login" element={<Navigate to="/supplier/auth/login" replace />} />
        <Route path="/supplier-register" element={<Navigate to="/supplier/auth/register" replace />} />

        {/* Admin Auth Routes (Clean Nested URLs) */}
        <Route path="/admin/auth/login" element={<AdminLogin />} />
        <Route path="/admin/login" element={<Navigate to="/admin/auth/login" replace />} />
        <Route path="/admin-login" element={<Navigate to="/admin/auth/login" replace />} />

        {/* Standalone Logistics Hub, Rider Auth & Public Tracking */}
        <Route path="/logistics/login" element={<LogisticsPortalLogin />} />
        <Route path="/rider/login" element={<RiderPortalAuth />} />
        <Route path="/rider/register" element={<RiderPortalAuth />} />
        <Route path="/track" element={<PublicTrackingPage />} />
        <Route path="/track/:awb" element={<PublicTrackingPage />} />

        <Route path="/user/login" element={<UserLogin />} />
        <Route path="/user-login" element={<Navigate to="/user/login" replace />} />
        <Route path="/affiliate/login" element={<AffiliateLogin />} />
        <Route path="/dropshipper-login" element={<DropshipperLogin />} />
        <Route 
          path="/dropshipper-dashboard" 
          element={
            <ProtectedRoute role="dropshipper">
              <DropshipperDashboard />
            </ProtectedRoute>
          } 
        />
        <Route 
          path="/dropshipper-shop" 
          element={
            <ProtectedRoute role="dropshipper">
              <DropshipperMyShop />
            </ProtectedRoute>
          } 
        />
        <Route path="/shop/:slug" element={<PublicDropshipperShop />} />
        <Route 
          path="/dropshipper-profile" 
          element={
            <ProtectedRoute role="dropshipper">
              <DropshipperProfileView />
            </ProtectedRoute>
          } 
        />
        <Route 
          path="/dropshipper-margin-config" 
          element={
            <ProtectedRoute role="dropshipper">
              <DropshipperMarginConfig />
            </ProtectedRoute>
          } 
        />
        <Route 
          path="/dropshipper-support" 
          element={
            <ProtectedRoute role="dropshipper">
              <DropshipperSupportDesk />
            </ProtectedRoute>
          } 
        />
        <Route 
          path="/dropshipper-orders-push" 
          element={
            <ProtectedRoute role="dropshipper" requiresKyc={true} featureName="Push Customer Orders to Supplier">
              <DropshipperOrdersPush />
            </ProtectedRoute>
          } 
        />
        <Route 
          path="/dropshipper-orders" 
          element={
            <ProtectedRoute role="dropshipper" requiresKyc={true} featureName="Push Customer Orders to Supplier">
              <DropshipperOrdersPush />
            </ProtectedRoute>
          } 
        />
        <Route 
          path="/dropshipper-push-orders" 
          element={
            <ProtectedRoute role="dropshipper" requiresKyc={true} featureName="Push Customer Orders to Supplier">
              <DropshipperOrdersPush />
            </ProtectedRoute>
          } 
        />
        <Route 
          path="/dropshipper-integrations" 
          element={
            <ProtectedRoute role="dropshipper" requiresKyc={true} featureName="Store Integrations & Webhook Channels">
              <DropshipperIntegrations />
            </ProtectedRoute>
          } 
        />
        <Route 
          path="/dropshipper-wholesale-catalog" 
          element={
            <ProtectedRoute role="dropshipper">
              <DropshipperWholesaleCatalog />
            </ProtectedRoute>
          } 
        />
        <Route 
          path="/wholesale-catalog" 
          element={
            <ProtectedRoute role="dropshipper">
              <DropshipperWholesaleCatalog />
            </ProtectedRoute>
          } 
        />
        <Route
          path="/dropshipper/*"
          element={
            <ProtectedRoute role="dropshipper">
              <Navigate to="/dropshipper-dashboard" replace />
            </ProtectedRoute>
          }
        />
        <Route path="/forgot-password" element={<ForgotPassword />} />


        {/* Customer Shopping Routes */}
        <Route path="/user-home" element={<HomeUserCustomer />} />
        <Route path="/product" element={<ProductDetail onNavigate={handleNav} onBack={handleBack} />} />
        <Route path="/product/:id" element={<ProductDetail onNavigate={handleNav} onBack={handleBack} />} />
        <Route path="/cart" element={<ShoppingCart onNavigate={handleNav} onBack={handleBack} />} />
        <Route path="/wishlist" element={<UserWishlist onNavigate={handleNav} onBack={handleBack} />} />
        <Route path="/explorer" element={<SearchCategoriesExplorer onNavigate={handleNav} onBack={handleBack} />} />
        <Route path="/categories" element={<SearchCategoriesExplorer onNavigate={handleNav} onBack={handleBack} />} />
        <Route path="/search" element={<SearchResults onNavigate={handleNav} onBack={handleBack} />} />
        <Route path="/category/:categorySlug" element={<SearchResults onNavigate={handleNav} onBack={handleBack} />} />
        <Route path="/sarees" element={<SareesCategoryListing onNavigate={handleNav} onBack={handleBack} />} />
        <Route path="/western" element={<WomenWesternCategory onNavigate={handleNav} onBack={handleBack} />} />
        {/* Curated Spotlight - hidden and redirected to /user-home */}
        <Route path="/spotlight" element={<Navigate to="/user-home" replace />} />
        <Route path="/flash" element={<Navigate to="/user-home" replace />} />
        <Route path="/luxe" element={<Navigate to="/user-home" replace />} />
        <Route path="/reviews" element={<RatingsReviews onNavigate={handleNav} onBack={handleBack} />} />

        {/* Protected Customer Account, Checkout, Orders, Returns & Reviews */}
        <Route element={<ProtectedRoute role="customer" />}>
          <Route path="/address" element={<CheckoutAddressSelection onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/payment" element={<CheckoutPayment onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/checkout" element={<Navigate to="/address" replace />} />
          <Route path="/write-review" element={<WriteAReview onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/user-dashboard" element={<Navigate to="/user-dashboard1" replace />} />
          <Route path="/users" element={<Navigate to="/user-dashboard1" replace />} />
          <Route path="/dashboard" element={<Navigate to="/user-dashboard1" replace />} />
          <Route path="/user_dashboard" element={<Navigate to="/user-dashboard1" replace />} />
          <Route path="/user-profile" element={<Navigate to="/user-dashboard1?tab=profile" replace />} />
          <Route path="/profile" element={<Navigate to="/user-dashboard1?tab=profile" replace />} />
          <Route path="/account-profile" element={<Navigate to="/user-dashboard1?tab=profile" replace />} />
          <Route path="/user-dashboard1" element={<UserWebDashboard1 onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/user-web-dashboard1" element={<UserWebDashboard1 onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/orders" element={<CustomerOrders onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/return-request" element={<ReturnRequest onNavigate={handleNav} onBack={handleBack} />} />
        </Route>

        <Route path="/support-center" element={<SupportCenter onNavigate={handleNav} onBack={handleBack} onOpenChat={() => handleNav('/conversation')} />} />
        <Route path="/support" element={<Navigate to="/support-center" replace />} />
        <Route path="/help" element={<Navigate to="/support-center" replace />} />
        <Route path="/raise-a-ticket" element={<RaiseATicket onNavigate={handleNav} onBack={handleBack} />} />
        <Route path="/raise-ticket" element={<Navigate to="/raise-a-ticket" replace />} />

        {/* ======================================================== */}
        {/* ── CLEAN SUPPLIER PORTAL ROUTES (PROTECTED) ──────────── */}
        {/* ======================================================== */}
        <Route
          element={
            <ProtectedRoute
              allowedRoles={['SUPPLIER_SUPER_ADMIN']}
              redirectTo="/supplier/auth/login"
            />
          }
        >
          <Route path="/supplier/super-admin" element={<SellerWebDashboard1 initialTab="super-admin" onNavigate={handleNav} onBack={handleBack} />} />
        </Route>

        <Route
          element={
            <ProtectedRoute
              allowedRoles={[
                'SUPPLIER',
                'SUPPLIER_SUPER_ADMIN',
                'OWNER',
                'CATALOG_STAFF',
                'ORDER_STAFF',
                'FINANCE_STAFF',
                'DISPATCH_STAFF',
                'CATALOG_EXECUTIVE',
                'FINANCE_ACCOUNTS',
              ]}
              redirectTo="/supplier/auth/login"
            />
          }
        >
          <Route path="/supplier/dashboard" element={<SellerWebDashboard1 initialTab="overview" onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/supplier/inventory" element={<SellerWebDashboard1 initialTab="inventory" onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/supplier/orders" element={<SellerWebDashboard1 initialTab="orders" onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/supplier/products/add" element={<SellerWebDashboard1 initialTab="add-product" onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/supplier/settlements" element={<SellerWebDashboard1 initialTab="finance" onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/supplier/dropship" element={<SellerWebDashboard1 initialTab="dropship" onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/supplier/returns" element={<SellerWebDashboard1 initialTab="returns" onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/supplier/reviews" element={<SellerWebDashboard1 initialTab="reviews" onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/supplier/kyc" element={<SellerWebDashboard1 initialTab="kyc" onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/supplier/analytics" element={<SellerWebDashboard1 initialTab="analytics" onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/supplier/profile" element={<SellerWebDashboard1 initialTab="profile" onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/supplier/staff" element={<SellerWebDashboard1 initialTab="staff" onNavigate={handleNav} onBack={handleBack} />} />
          <Route path="/supplier/*" element={<Navigate to="/supplier/dashboard" replace />} />
          <Route path="/add-category" element={<Navigate to="/supplier/products/add" replace />} />

          {/* ── LEGACY SUPPLIER HYPHENATED ROUTE REDIRECTS (PROTECTED) ── */}
          <Route path="/seller-web-dashboard1" element={<Navigate to="/supplier/dashboard" replace />} />
          <Route path="/seller-dashboard1" element={<Navigate to="/supplier/dashboard" replace />} />
          <Route path="/seller-dashboard" element={<Navigate to="/supplier/dashboard" replace />} />
          <Route path="/supplier-dashboard-1" element={<Navigate to="/supplier/dashboard" replace />} />
          <Route path="/supplier-dashboard-2" element={<Navigate to="/supplier/dashboard" replace />} />
          <Route path="/sellers" element={<Navigate to="/supplier/dashboard" replace />} />
          <Route path="/seller" element={<Navigate to="/supplier/dashboard" replace />} />

          <Route path="/supplier-inventory" element={<Navigate to="/supplier/inventory" replace />} />
          <Route path="/supplier-inventory1" element={<Navigate to="/supplier/inventory" replace />} />
          <Route path="/seller-inventory1" element={<Navigate to="/supplier/inventory" replace />} />

          <Route path="/supplier-orders" element={<Navigate to="/supplier/orders" replace />} />
          <Route path="/supplier-orders1" element={<Navigate to="/supplier/orders" replace />} />
          <Route path="/seller-orders1" element={<Navigate to="/supplier/orders" replace />} />

          <Route path="/add-product" element={<Navigate to="/supplier/products/add" replace />} />
          <Route path="/supplier-add-product1" element={<Navigate to="/supplier/products/add" replace />} />
          <Route path="/seller-add-product1" element={<Navigate to="/supplier/products/add" replace />} />
          <Route path="/seller/add-product" element={<Navigate to="/supplier/products/add" replace />} />
          <Route path="/supplier/add-product" element={<Navigate to="/supplier/products/add" replace />} />
          <Route path="/seller/products/add" element={<Navigate to="/supplier/products/add" replace />} />

          <Route path="/supplier-kyc1" element={<Navigate to="/supplier/kyc" replace />} />
          <Route path="/seller-kyc1" element={<Navigate to="/supplier/kyc" replace />} />

          <Route path="/supplier-settlements1" element={<Navigate to="/supplier/settlements" replace />} />
          <Route path="/seller-settlements1" element={<Navigate to="/supplier/settlements" replace />} />

          <Route path="/supplier-dropship1" element={<Navigate to="/supplier/dropship" replace />} />
          <Route path="/seller-dropship1" element={<Navigate to="/supplier/dropship" replace />} />

          <Route path="/supplier-returns1" element={<Navigate to="/supplier/returns" replace />} />
          <Route path="/seller-returns1" element={<Navigate to="/supplier/returns" replace />} />
          <Route path="/supplier-returns" element={<Navigate to="/supplier/returns" replace />} />

          <Route path="/supplier-reviews1" element={<Navigate to="/supplier/reviews" replace />} />
          <Route path="/supplier-reviews" element={<Navigate to="/supplier/reviews" replace />} />
          <Route path="/seller-reviews1" element={<Navigate to="/supplier/reviews" replace />} />

          <Route path="/supplier-analytics1" element={<Navigate to="/supplier/analytics" replace />} />
          <Route path="/seller-analytics1" element={<Navigate to="/supplier/analytics" replace />} />

          <Route path="/supplier-profile" element={<Navigate to="/supplier/profile" replace />} />
          <Route path="/supplier-profile1" element={<Navigate to="/supplier/profile" replace />} />
          <Route path="/seller-profile1" element={<Navigate to="/supplier/profile" replace />} />
          <Route path="/supplier-rot-ledger" element={<Navigate to="/supplier/returns" replace />} />
          <Route path="/dropship-fulfilment" element={<Navigate to="/supplier/dropship" replace />} />
        </Route>
        <Route
          path="/dropshipper"
          element={<DropshipperLandingPage onNavigate={handleNav} onBack={handleBack} />}
        />
        <Route
          path="/dropship"
          element={<DropshipperLandingPage onNavigate={handleNav} onBack={handleBack} />}
        />
        <Route
          path="/join-dropshipper"
          element={<DropshipperLandingPage onNavigate={handleNav} onBack={handleBack} />}
        />
        <Route
          path="/dropshipper-landing"
          element={<DropshipperLandingPage onNavigate={handleNav} onBack={handleBack} />}
        />
        <Route
          path="/supplier"
          element={<SupplierLandingPage onNavigate={handleNav} onBack={handleBack} />}
        />
        <Route
          path="/become-supplier"
          element={<SupplierLandingPage onNavigate={handleNav} onBack={handleBack} />}
        />
        <Route
          path="/supplier-landing"
          element={<SupplierLandingPage onNavigate={handleNav} onBack={handleBack} />}
        />

        {/* Standalone Logistics Control Tower & Rider Mobile Portal (Protected) */}
        <Route
          element={
            <ProtectedRoute
              allowedRoles={['ADMIN', 'SUPER_ADMIN', 'LOGISTICS_MANAGER', 'LOGISTICS_ADMIN', 'WAREHOUSE_MANAGER']}
              redirectTo="/logistics/login"
            />
          }
        >
          <Route path="/logistics" element={<StandaloneLogisticsPanel />} />
        </Route>

        <Route
          element={
            <ProtectedRoute
              allowedRoles={['DRIVER', 'RIDER', 'ADMIN', 'SUPER_ADMIN', 'LOGISTICS_MANAGER', 'LOGISTICS_ADMIN', 'WAREHOUSE_MANAGER']}
              redirectTo="/rider/login"
            />
          }
        >
          <Route path="/rider" element={<RiderAppDashboard />} />
        </Route>

        {/* Admin Panel Routes (Protected) */}

        <Route element={<ProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN']} redirectTo="/admin/auth/login" />}>
          <Route path="/admin" element={<AdminWebPanel />} />
          <Route path="/admin/dashboard" element={<Navigate to="/admin" replace />} />
          <Route path="/admin/*" element={<Navigate to="/admin" replace />} />
          <Route path="/admin-panel" element={<Navigate to="/admin" replace />} />
          <Route path="/admin-panel1" element={<Navigate to="/admin" replace />} />
          <Route path="/admin-support" element={<Navigate to="/admin" replace />} />
          <Route path="/admin-rot-rules" element={<Navigate to="/admin" replace />} />
          <Route path="/admin-dropshipper-kyc" element={<Navigate to="/admin" replace />} />
          <Route path="/admin-kyc" element={<Navigate to="/admin" replace />} />
          <Route path="/admin-affiliate-kyc" element={<Navigate to="/admin" replace />} />
          <Route path="/admin-returns" element={<Navigate to="/admin" replace />} />
          <Route path="/admin-catalog" element={<Navigate to="/admin" replace />} />
          <Route path="/campaign-flow" element={<Navigate to="/admin" replace />} />
          <Route path="/admin-analytics" element={<Navigate to="/admin" replace />} />
          <Route path="/analytics" element={<Navigate to="/admin" replace />} />
        </Route>

        {/* Customer Policy & Legal Pages (Unified, Production-Grade Document Viewer) */}
        <Route path="/terms-and-conditions" element={<PolicyPage />} />
        <Route path="/terms" element={<PolicyPage />} />
        <Route path="/terms-of-service" element={<PolicyPage />} />
        <Route path="/p/terms-and-conditions" element={<PolicyPage />} />

        <Route path="/privacy-policy" element={<PolicyPage />} />
        <Route path="/privacy" element={<PolicyPage />} />
        <Route path="/p/privacy-policy" element={<PolicyPage />} />

        <Route path="/return-and-refund-policy" element={<PolicyPage />} />
        <Route path="/refund-policy" element={<PolicyPage />} />
        <Route path="/return-policy" element={<PolicyPage />} />
        <Route path="/returns-policy" element={<PolicyPage />} />
        <Route path="/p/return-and-refund-policy" element={<PolicyPage />} />

        <Route path="/shipping-policy" element={<PolicyPage />} />
        <Route path="/shipping" element={<PolicyPage />} />
        <Route path="/delivery-policy" element={<PolicyPage />} />
        <Route path="/p/shipping-policy" element={<PolicyPage />} />

        {/* Dynamic Published CMS & Policies Routes (Full alias support) */}
        <Route path="/p/:slug" element={<PolicyPage />} />
        <Route path="/p" element={<PolicyPage />} />
        <Route path="/policy/:slug" element={<PolicyPage />} />
        <Route path="/policy" element={<PolicyPage />} />
        <Route path="/policies/:slug" element={<PolicyPage />} />
        <Route path="/policies" element={<PolicyPage />} />

        {/* Navigation Aliases for Reseller and Supplier */}
        <Route path="/reseller" element={<Navigate to="/reseller-home" replace />} />
        <Route path="/reseller-hub" element={<Navigate to="/reseller-home" replace />} />
        <Route path="/seller/register" element={<Navigate to="/supplier-register" replace />} />
        <Route path="/seller/landing" element={<Navigate to="/become-supplier" replace />} />
        <Route path="/become-a-supplier" element={<Navigate to="/become-supplier" replace />} />

        {/* Fallback Catch-all Route to prevent blank screens on unknown paths */}
        <Route path="*" element={<Navigate to="/user-home" replace />} />
      </Routes>
      </Suspense>
      </ErrorBoundary>
    </div>
  );
}

export default function App({ serverLocation } = {}) {
  if (serverLocation !== undefined) {
    return <StaticRouter location={serverLocation}><AppRoutes /></StaticRouter>;
  }
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
