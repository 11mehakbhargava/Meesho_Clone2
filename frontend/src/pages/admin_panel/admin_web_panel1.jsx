import { resolveClientAuthToken } from '../../utils/authToken';
import { useState, useEffect, useMemo } from 'react';
import { useSelector } from 'react-redux';
import axios from 'axios';
import { API_V1_BASE } from '../../config/apiConfig';
import { useLogout } from '../../hooks/useLogout';
import UserProfile from '../../components/common/UserProfile';
import AdminUsersManagement from '../../components/admin/users/AdminUsersManagement';
import AdminDashboardOverview from '../../components/admin/dashboard/AdminDashboardOverview';
import AdminKycManagement from '../../components/admin/kyc/AdminKycManagement';
import AdminOrdersManagement from '../../components/admin/orders/AdminOrdersManagement';
import AdminLogisticsManagement from '../../components/admin/logistics/AdminLogisticsManagement';
import AdminReturnsManagement from '../../components/admin/returns/AdminReturnsManagement';
import AdminProductsManagement from '../../components/admin/products/AdminProductsManagement';
import AdminSellersManagement from '../../components/admin/sellers/AdminSellersManagement';
import AdminFinanceManagement from '../../components/admin/finance/AdminFinanceManagement';
import AdminDropshipperPlansManagement from '../../components/admin/dropshipperPlans/AdminDropshipperPlansManagement';
import AdminAnalyticsManagement from '../../components/admin/analytics/AdminAnalyticsManagement';
import AdminSupportManagement from '../../components/admin/support/AdminSupportManagement';
import AdminCategoriesManagement from '../../components/admin/categories/AdminCategoriesManagement';
import AdminCouponsManagement from '../../components/admin/coupons/AdminCouponsManagement';
import AdminBannersManagement from '../../components/admin/banners/AdminBannersManagement';
import AdminCmsManagement from '../../components/admin/cms/AdminCmsManagement';
import AdminSeoManagement from '../../components/admin/seo/AdminSeoManagement';
import AdminReviewsManagement from '../../components/admin/reviews/AdminReviewsManagement';
import AdminFlashSaleManagement from '../../components/admin/flashSale/AdminFlashSaleManagement';
import AdminSettingsManagement from '../../components/admin/settings/AdminSettingsManagement';
import AdminBroadcastManagement from '../../components/admin/broadcast/AdminBroadcastManagement';
import AdminStaffManagement from '../../components/admin/staff/AdminStaffManagement';
import AdminAuditManagement from '../../components/admin/audit/AdminAuditManagement';
import OrderSoundAlertWidget from '../../components/admin/orders/OrderSoundAlertWidget';
import DashboardLayout from '../../components/layout/DashboardLayout';
import {
  LayoutDashboard, ShieldCheck, Truck, Users,
  Package, ShoppingCart, RotateCcw, LineChart,
  Banknote, Store, Headphones, Layers, Ticket, Image, FileText, Globe, Star, Zap, Sliders, Megaphone,
  UserCheck, FileClock, Clock, Crown
} from 'lucide-react';
// Categorized Nested Admin Master Menu
const ADMIN_MENU = [
  // 1. Overview Hub
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },

  // 2. Catalog & Products
  {
    id: 'catalog-group',
    label: 'Catalog & Products',
    icon: Package,
    children: [
      { id: 'products', label: 'Products Master', icon: Package },
      { id: 'categories', label: 'Categories', icon: Layers },
      { id: 'reviews', label: 'Reviews & Ratings ⭐', icon: Star },
    ],
  },

  // 3. Orders & Logistics
  {
    id: 'orders-group',
    label: 'Orders & Logistics',
    icon: ShoppingCart,
    children: [
      { id: 'orders', label: 'All Orders', icon: ShoppingCart },
      { id: 'logistics', label: 'Supply Chain & Logistics 🚚', icon: Truck },
      { id: 'returns', label: 'Returns & Refunds', icon: RotateCcw },
    ],
  },

  // 4. Partners & KYC
  {
    id: 'partners-group',
    label: 'Partners & KYC',
    icon: ShieldCheck,
    children: [
      { id: 'supplier-kyc', label: 'Supplier KYC', icon: Store },
      { id: 'dropshipper-kyc', label: 'Dropshipper KYC', icon: Truck, path: '/admin-dropshipper-kyc' },
      { id: 'affiliate-kyc', label: 'Affiliate KYC', icon: Users, path: '/admin-affiliate-kyc' },
      { id: 'sellers', label: 'Sellers / Vendors', icon: Store },
      { id: 'users', label: 'Customers / Users', icon: Users, path: '/user-dashboard' },
    ],
  },

  // 5. Marketing & Deals
  {
    id: 'marketing-group',
    label: 'Marketing & Deals',
    icon: Zap,
    children: [
      { id: 'flash-sale', label: 'Flash Sale & Deals ⚡', icon: Zap },
      { id: 'coupons', label: 'Coupons 🎟️', icon: Ticket },
      { id: 'banners', label: 'Homepage Banners 🎨', icon: Image },
      { id: 'broadcast', label: 'Announcements 📢', icon: Megaphone },
    ],
  },

  // 6. Finance & Reports
  {
    id: 'finance-group',
    label: 'Finance & Analytics',
    icon: Banknote,
    children: [
      { id: 'finance', label: 'Finance & Payouts', icon: Banknote },
      { id: 'dropshipper-plans', label: 'Dropshipper Plans 💎', icon: Crown },
      { id: 'analytics', label: 'Business Analytics', icon: LineChart },
    ],
  },

  // 7. System & Settings
  {
    id: 'system-group',
    label: 'System & Settings',
    icon: Sliders,
    children: [
      { id: 'staff', label: 'Staff & Roles (RBAC) 👥', icon: UserCheck },
      { id: 'audit', label: 'Audit Logs 📜', icon: FileClock },
      { id: 'settings', label: 'Platform Settings ⚙️', icon: Sliders },
      { id: 'seo', label: 'SEO & Sitemap 🌐', icon: Globe },
      { id: 'cms', label: 'CMS & Legal Pages 📄', icon: FileText },
      { id: 'support', label: 'Support Desk 🎧', icon: Headphones },
    ],
  },
];


export default function AdminWebPanel() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [staffInfo, setStaffInfo] = useState(null);
  const user = useSelector((state) => state.user?.currentUser);

  // Real name ya email ka prefix
  const adminName = user?.fullName || user?.email?.split('@')[0] || "Admin";

  // Custom Firebase Logout Hook call
  const handleLogout = useLogout('/admin/auth/login');

  useEffect(() => {
    const fetchCurrentStaffPermissions = async () => {
      try {
        const token = await resolveClientAuthToken('admin');
        if (!token) return;
        const res = await axios.get(`${API_V1_BASE}/admin-staff`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.data?.success && Array.isArray(res.data.data)) {
          const currentStaff = res.data.data.find(
            (s) => s.email?.toLowerCase() === user?.email?.toLowerCase()
          );
          if (currentStaff) {
            setStaffInfo(currentStaff);
          }
        }
      } catch {
        // Silently default to super admin
      }
    };
    if (user?.email) {
      fetchCurrentStaffPermissions();
    }
  }, [user?.email]);

  const isMasterRoot = staffInfo?.isPlatformOwner === true && staffInfo.isVerified === true && staffInfo.status === 'ACTIVE';
  
  // Non-master users MUST have active, verified staff record with assigned role
  const isPendingApproval = !isMasterRoot && (
    !staffInfo || 
    staffInfo.role === 'PENDING' || 
    staffInfo.status === 'PENDING_APPROVAL' || 
    staffInfo.status === 'PENDING_VERIFICATION' || 
    staffInfo.isVerified !== true
  );

  const isSuperAdmin =
    isMasterRoot ||
    (!isPendingApproval && (staffInfo?.role === 'SUPER_ADMIN' || (Array.isArray(staffInfo?.permissions) && staffInfo.permissions.includes('ALL'))));

  const filteredMenuItems = useMemo(() => {
    if (isSuperAdmin) return ADMIN_MENU;
    if (isPendingApproval) {
      return ADMIN_MENU.filter((item) => item.id === 'dashboard');
    }
    const allowed = Array.isArray(staffInfo?.permissions) ? staffInfo.permissions : [];
    return ADMIN_MENU.map((item) => {
      if (item.id === 'dashboard') return item;
      if (item.children) {
        const allowedChildren = item.children.filter(c => allowed.includes(c.id) || allowed.includes(item.id));
        if (allowedChildren.length > 0) {
          return { ...item, children: allowedChildren };
        }
        return null;
      }
      return allowed.includes(item.id) ? item : null;
    }).filter(Boolean);
  }, [isSuperAdmin, isPendingApproval, staffInfo]);

  // Helper function to get Title and Subtitle dynamically based on Active Tab
  const getPageHeader = () => {
    switch (activeTab) {
      case 'profile':
        return { title: "Account Settings", subtitle: "" };
      case 'dashboard':
        return { title: "Dashboard Overview", subtitle: "" };
      case 'kyc':
      case 'supplier-kyc':
      case 'dropshipper-kyc':
      case 'affiliate-kyc':
        return { title: "KYC Verifications", subtitle: "" };
      case 'users':
        return { title: "Manage Users", subtitle: "" };
      case 'products':
        return { title: "Product Catalog & Moderation", subtitle: "Inspect supplier listings, manage inventory, and monitor stock levels" };
      case 'categories':
        return { title: "Category Master & Taxonomies", subtitle: "Organize catalog hierarchies, manage category slugs, and link products" };
      case 'reviews':
        return { title: "Customer Reviews & Moderation Hub", subtitle: "Inspect buyer feedback, moderate customer unboxing photos, and manage ratings" };
      case 'flash-sale':
        return { title: "Flash Sales & Lightning Deals Manager", subtitle: "Configure live countdown timers, campaign banners, and featured deal products" };
      case 'coupons':
        return { title: "Coupons & Promotional Codes", subtitle: "Configure promotional discounts, validate campaigns, and track customer redemptions" };
      case 'banners':
        return { title: "Homepage Banners & Carousels", subtitle: "Curate interactive hero sliders, seasonal promotional banners, and campaign redirects" };
      case 'cms':
        return { title: "CMS & Legal Policy Pages", subtitle: "Manage Privacy Policy, Terms, Return policies, and custom storefront pages with SEO tags" };
      case 'seo':
        return { title: "Technical SEO & Sitemap Manager", subtitle: "Live search engine indexing, robots.txt directives, and sitemaps.org protocol" };
      case 'settings':
        return { title: "Global Platform Business Settings", subtitle: "Configure commission cuts, reseller payouts, free delivery thresholds, and payment gateway controls" };
      case 'broadcast':
        return { title: "Push Announcements & Broadcast Center", subtitle: "Dispatch targeted marketing alerts and platform notifications across all user devices" };
      case 'staff':
        return { title: "Staff Roles & Access Control (RBAC)", subtitle: "Delegate sub-admin privileges, configure role presets, and restrict operational tab access" };
      case 'audit':
        return { title: "Admin Activity Audit Logs", subtitle: "Immutable forensic activity trail capturing moderation, settings changes, and privileged updates" };
      case 'orders':
        return { title: "Manage Orders", subtitle: "Track, fulfill, and monitor customer orders" };
      case 'logistics':
        return { title: "Supply Chain & Logistics", subtitle: "Manage hubs, courier partners, AWBs, thermal labels, manifests, & NDR exceptions" };
      case 'returns':
        return { title: "Returns & Refunds", subtitle: "Inspect claims, manage pickups, and process customer refunds" };
      case 'sellers':
        return { title: "Seller & Supplier Management", subtitle: "Monitor registered vendors, verify business credentials, and manage partner tiers" };
      case 'finance':
      case 'earnings':
        return { title: "Finance, Escrow & Settlements", subtitle: "Manage partner escrow wallets, process withdrawal payouts, and monitor transaction ledger" };
      case 'dropshipper-plans':
        return { title: "Dropshipper Plans & Revenue", subtitle: "Manage subscription tiers, top-up packs, withdrawal commissions, and monetization revenue" };
      case 'analytics':
        return { title: "Business Intelligence & Analytics", subtitle: "Analyze sales trends, order progression, catalog distribution, and top suppliers" };
      case 'support':
        return { title: "Customer & Partner Support Desk", subtitle: "Arbitrate disputes, manage support tickets, and resolve buyer or seller inquiries" };
      default: {
        // Fallback: Menu se title nikal lo
        const item = ADMIN_MENU.find(m => m.id === activeTab) || ADMIN_MENU.flatMap(m => m.children || []).find(c => c.id === activeTab);
        return { title: item?.label || "Admin Panel", subtitle: "" };
      }
    }
  };

  const headerInfo = getPageHeader();

  return (
    <DashboardLayout
      menuItems={filteredMenuItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      roleName="ADMIN"
      userName={adminName}
      pageTitle={headerInfo.title}
      pageSubtitle={headerInfo.subtitle}
      onLogout={handleLogout}
    >

      {/* ===== YAHAN BAAKI PAGES AAYENGE ===== */}

      {isPendingApproval && (
        <div className="mb-6 p-4 bg-amber-50 border border-amber-300 rounded-2xl flex items-start gap-3 shadow-xs animate-in fade-in">
          <div className="p-2 bg-amber-100 text-amber-800 rounded-xl mt-0.5 shrink-0">
            <Clock className="w-5 h-5 text-amber-700" />
          </div>
          <div>
            <h4 className="text-sm font-extrabold text-amber-950">
              Admin Account Pending Approval & Role Assignment
            </h4>
            <p className="text-xs text-amber-800 mt-0.5 leading-relaxed">
              Your administrator account registration has been received successfully. A Super Administrator must assign your operational role (Support Agent, Moderator, Finance Officer, or Super Admin) from the Staff & Roles section before access to functional tools will unlock.
            </p>
          </div>
        </div>
      )}

      {activeTab === 'profile' && (
        <UserProfile
          name={adminName}
          email={user?.email || "No Email Found"}
          role="Administrator Role"
          status="Active"
        />
      )}

      {activeTab === 'dashboard' && (
        <AdminDashboardOverview onNavigateTab={(tab) => setActiveTab(tab)} />
      )}

      {(activeTab === 'kyc' || activeTab === 'supplier-kyc' || activeTab === 'dropshipper-kyc' || activeTab === 'affiliate-kyc') && (
        <AdminKycManagement
          key={activeTab}
          initialType={activeTab === 'supplier-kyc'
            ? 'supplier' : activeTab === 'dropshipper-kyc' ? 'dropshipper' : activeTab === 'affiliate-kyc' ? 'affiliate' : 'all'}
        />
      )}

      {activeTab === 'users' && (
        <AdminUsersManagement canManage={isSuperAdmin} />
      )}

      {activeTab === 'products' && (
        <AdminProductsManagement />
      )}

      {activeTab === 'categories' && (
        <AdminCategoriesManagement />
      )}

      {activeTab === 'reviews' && (
        <AdminReviewsManagement />
      )}

      {activeTab === 'flash-sale' && (
        <AdminFlashSaleManagement />
      )}

      {activeTab === 'coupons' && (
        <AdminCouponsManagement />
      )}

      {activeTab === 'banners' && (
        <AdminBannersManagement />
      )}

      {activeTab === 'cms' && (
        <AdminCmsManagement />
      )}

      {activeTab === 'seo' && (
        <AdminSeoManagement />
      )}

      {activeTab === 'settings' && (
        <AdminSettingsManagement />
      )}

      {activeTab === 'broadcast' && (
        <AdminBroadcastManagement />
      )}

      {activeTab === 'staff' && (
        <AdminStaffManagement />
      )}

      {activeTab === 'audit' && (
        <AdminAuditManagement />
      )}

      {activeTab === 'orders' && (
        <AdminOrdersManagement />
      )}

      {activeTab === 'logistics' && (
        <AdminLogisticsManagement />
      )}

      {activeTab === 'returns' && (
        <AdminReturnsManagement />
      )}

      {activeTab === 'sellers' && (
        <AdminSellersManagement />
      )}

      {(activeTab === 'finance' || activeTab === 'earnings') && (
        <AdminFinanceManagement />
      )}

      {activeTab === 'dropshipper-plans' && (
        <AdminDropshipperPlansManagement />
      )}

      {activeTab === 'analytics' && (
        <AdminAnalyticsManagement />
      )}

      {activeTab === 'support' && (
        <AdminSupportManagement />
      )}

      {/* Real-Time Order Sound Alert & Live Radar Widget */}
      <OrderSoundAlertWidget onNavigateToOrders={setActiveTab} />

    </DashboardLayout>
  );
}
