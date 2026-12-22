import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { signInWithEmailAndPassword, createUserWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../../utils/firebase';
import { useDispatch } from 'react-redux';
import { loginSuccess } from '../../redux/userSlice';
import supplierApiService, { buildDefaultStoreName } from '../../services/supplierApiService';
import { setStoredSupplierSubRole, setStoredSupplierPermissions } from './supplierNavConfig';
import { Eye, EyeOff } from 'lucide-react';

export default function SupplierLogin({ onNavigate, onBack, defaultTab }) {
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();

  // Detect active tab from prop or URL
  const initialTab = defaultTab || (location?.pathname?.includes('register') ? 'register' : 'login');
  const [activeTab, setActiveTab] = useState(initialTab);

  // Sync state if defaultTab prop or location changes
  useEffect(() => {
    Promise.resolve().then(() => {
      if (defaultTab) {
        setActiveTab(defaultTab);
      } else if (location?.pathname?.includes('register')) {
        setActiveTab('register');
      } else if (location?.pathname?.includes('login')) {
        setActiveTab('login');
      }
    });
  }, [defaultTab, location?.pathname]);

  const handleNav = (path) => {
    if (onNavigate) {
      onNavigate(path);
    } else {
      navigate(path);
    }
  };

  const handleGoBack = () => {
    if (onBack) {
      onBack();
    } else {
      handleNav('/supplier/dashboard');
    }
  };

  const handleTabToggle = (tab) => {
    setActiveTab(tab);
    setErrorMessage('');
    setSuccessMessage('');
    setApprovalBanner(null);
    try {
      window.history.replaceState(null, '', tab === 'register' ? '/supplier/auth/register' : '/supplier/auth/login');
    } catch {
      // Fallback
    }
  };

  // ==========================================
  // --- LOGIN STATE & LOGIC (EMAIL ONLY) ---
  // ==========================================
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);

  // Handle Login via Firebase Auth + Database Sync
  const handleEmailLogin = async (e) => {
    e?.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setErrorMessage('Please enter your supplier email');
      return;
    }
    if (!password) {
      setErrorMessage('Please enter your password');
      return;
    }

    setIsLoading(true);
    setErrorMessage('');
    setApprovalBanner(null);
    try {
      let res = null;
      let sessionToken = null;

      // 1. Direct PostgreSQL Database Login (Primary for Staff & Pre-Authorized Suppliers)
      try {
        const dbRes = await supplierApiService.loginSupplier({
          email: cleanEmail,
          password: password,
        });
        if (dbRes && dbRes.success && dbRes.user) {
          res = dbRes;
          sessionToken = dbRes.token;
        }
      } catch (dbErr) {
        const msg = dbErr.message || '';
        // If wrong password, pending approval, rejected, or suspended account in database, stop and notify user immediately
        if (
          dbErr.approvalStatus === 'PENDING' ||
          dbErr.approvalStatus === 'REJECTED' ||
          dbErr.isSuspended ||
          msg.includes('Invalid') ||
          msg.includes('Suspended') ||
          msg.includes('Pending') ||
          msg.includes('Rejected') ||
          msg.includes('Access Denied')
        ) {
          throw dbErr;
        }
      }

      // 2. If direct DB login didn't succeed (e.g. legacy Firebase-only account), fallback to Firebase Client Auth
      if (!res) {
        let userCredential = null;
        try {
          userCredential = await signInWithEmailAndPassword(auth, cleanEmail, password);
        } catch (authErr) {
          if (authErr.code === 'auth/user-not-found' || authErr.code === 'auth/invalid-credential') {
            try {
              userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
            } catch {
              throw authErr;
            }
          } else {
            throw authErr;
          }
        }

        const firebaseUser = userCredential.user;
        const idToken = await firebaseUser.getIdToken();

        res = await supplierApiService.loginSupplier({
          firebaseUid: firebaseUser.uid,
          email: firebaseUser.email,
          password: password,
          idToken,
        });
        sessionToken = res.token || idToken;
      }

      // 3. Save Session & Sync Redux Store
      supplierApiService.saveAuthSession(sessionToken, res.user);
      dispatch(loginSuccess(res.user));

      // 4. Sync Role & Permissions locally
      if (res.user?.supplierRole) {
        setStoredSupplierSubRole(res.user.supplierRole);
      }
      if (Array.isArray(res.user?.permissions)) {
        setStoredSupplierPermissions(res.user.permissions);
      }

      setSuccessMessage(`Welcome back, ${res.user?.fullName || res.user?.storeName || 'Supplier'}! Redirecting...`);
      const targetPath =
        (res.user?.supplierRole || '').toUpperCase() === 'SUPPLIER_SUPER_ADMIN'
          ? '/supplier/super-admin'
          : '/supplier/dashboard';
      setTimeout(() => {
        handleNav(targetPath);
      }, 700);
    } catch (err) {
      console.error('Supplier login error:', err);
      if (err.approvalStatus === 'PENDING') {
        setApprovalBanner({
          status: 'PENDING',
          title: '⏳ Store Approval Pending',
          message:
            err.message ||
            'Your supplier registration is awaiting Supplier Super Admin approval before you can access the dashboard.',
        });
      } else if (err.approvalStatus === 'REJECTED') {
        setApprovalBanner({
          status: 'REJECTED',
          title: '❌ Registration Rejected',
          message: err.message || 'Your supplier registration was rejected.',
          reason: err.rejectionReason || '',
        });
      } else if (err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
        setErrorMessage('Invalid Email or Password. Please verify your credentials or register your account.');
      } else if (err.code === 'auth/too-many-requests') {
        setErrorMessage('Too many failed attempts. Please try again after a few minutes.');
      } else {
        setErrorMessage(err.message || 'Login failed. Please check your credentials and try again.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  // ==========================================
  // --- REGISTRATION STATE & LOGIC ---
  // ==========================================
  const [regData, setRegData] = useState(() => {
    let prefillPhone = '';
    try {
      prefillPhone = sessionStorage.getItem('mshoppy_supplier_prefill_phone') || '';
    } catch { /* ignore */ }
    return {
      fullName: '',
      phone: prefillPhone,
      email: '',
      password: '',
    };
  });

  const [agreeTerms, setAgreeTerms] = useState(true);

  // Common Feedback State
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [approvalBanner, setApprovalBanner] = useState(null);

  const handleRegChange = (e) => {
    const { name, value } = e.target;
    setRegData((prev) => ({
      ...prev,
      [name]: value,
    }));
    setErrorMessage('');
  };

  // Registration Submission (Firebase Auth + Database Profile Creation)
  const handleRegisterSubmit = async (e) => {
    e?.preventDefault();

    if (!regData.fullName.trim()) {
      setErrorMessage('Please enter your full name');
      return;
    }
    const cleanPhone = regData.phone.replace(/\D/g, '');
    if (cleanPhone.length !== 10) {
      setErrorMessage('A valid 10-digit mobile number is required');
      return;
    }
    if (!regData.email.trim() || !regData.email.includes('@')) {
      setErrorMessage('Please enter a valid email address');
      return;
    }
    if (!regData.password || regData.password.length < 6) {
      setErrorMessage('Password must be at least 6 characters long');
      return;
    }
    if (!agreeTerms) {
      setErrorMessage('Please accept the MShoppy Supplier Terms & Conditions');
      return;
    }

    setIsLoading(true);
    setErrorMessage('');
    setApprovalBanner(null);
    try {
      const cleanEmail = regData.email.trim().toLowerCase();

      // 1. Create User in Firebase Auth (matching adminLogin pattern)
      const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, regData.password);
      const firebaseUser = userCredential.user;
      const idToken = await firebaseUser.getIdToken();

      // 2. Create Supplier Profile in Database (POST /supplier/auth/register)
      const res = await supplierApiService.registerSupplier({
        firebaseUid: firebaseUser.uid,
        email: firebaseUser.email,
        fullName: regData.fullName.trim(),
        storeName: buildDefaultStoreName(regData.fullName.trim(), 'Supplier'),
        phone: cleanPhone,
        password: regData.password,
        idToken,
      });

      if (res.pendingApproval || res.approvalStatus === 'PENDING') {
        setApprovalBanner({
          status: 'PENDING',
          title: '⏳ Registration Submitted — Awaiting Approval',
          message:
            res.message ||
            'Your Supplier Store Owner account has been created and is awaiting Supplier Super Admin approval. Once approved, you can log in with your email and password.',
        });
        setSuccessMessage('Registration submitted! Pending Supplier Super Admin approval.');
        return;
      }

      // 3. Save Session & Sync Redux Store (Pre-authorized staff linking)
      supplierApiService.saveAuthSession(res.token || idToken, res.user);
      dispatch(loginSuccess(res.user));

      // 4. Sync Role & Permissions locally
      if (res.user?.supplierRole) {
        setStoredSupplierSubRole(res.user.supplierRole);
      }
      if (Array.isArray(res.user?.permissions)) {
        setStoredSupplierPermissions(res.user.permissions);
      }

      setSuccessMessage('🎉 Congratulations! Your supplier account has been registered successfully. Redirecting...');
      setTimeout(() => {
        handleNav('/supplier/dashboard');
      }, 1000);
    } catch (err) {
      console.error('Supplier registration error:', err);
      if (err.code === 'auth/email-already-in-use') {
        setErrorMessage('This email is already registered. If you are a Store Team Member, please switch to the Login tab and enter your assigned password.');
      } else if (err.code === 'auth/weak-password') {
        setErrorMessage('Password is too weak. Please use at least 6 characters.');
      } else {
        setErrorMessage(err.message || 'Registration failed. Please check your details and try again.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="bg-[#fff4f6] text-[#4a2135] min-h-screen w-full overflow-x-hidden relative font-sans flex flex-col items-center">
      {/* 1. Top Curved Banner Graphic */}
      <div className="absolute top-0 left-0 w-full h-[320px] sm:h-[350px] overflow-hidden [clip-path:ellipse(110%_100%_at_50%_0%)] bg-[#ff7293]/20 z-0 pointer-events-none">
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#fff4f6]/95 z-10" />
        <img
          className="w-full h-full object-cover mix-blend-multiply opacity-80"
          alt="MShoppy Supplier Access"
          src="https://lh3.googleusercontent.com/aida-public/AB6AXuA17Odz0VuEd9507iy5ggYedrO4p3lV7PTifqh_NIFIjMwYs7F7xvv7dJPF3VZ6Z11llVLVw5xtNaMn4qJcaZlijJ5VYBvw4lkhDG0GaD_3mqVC6fp_xGCsC_hT5Kl2Yvq85636Vd8iv-Nfvmw3A5Otx5SstITEeJ4evOSjB2EZqGwhDYhrJHL4AtEO6BSjDVRSWi-AhA3f8HCmXuKT-yo3NUOxOwpD4XR4x4e-hJLySUEWwuFS8o8Obusm8jNEjV35CWqYtkzkNNg"
        />
      </div>

      {/* Top Floating Badge & Back Button */}
      <header className="relative z-20 pt-7 pb-3 w-full flex items-center justify-center">
        {/* Subtle Back Button */}
        <button
          onClick={handleGoBack}
          className="absolute left-5 sm:left-8 top-7 w-9 h-9 rounded-full bg-white/85 backdrop-blur-md shadow-xs border border-white/60 flex items-center justify-center text-slate-700 hover:text-[#9e003f] transition cursor-pointer"
          title="Go Back"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
        </button>

        {/* Brand Pill Badge - Matching "MSHOPPY USER" from reference */}
        <div className="bg-white/95 backdrop-blur-md px-6 py-2 rounded-full border border-white/50 shadow-[0_8px_25px_rgba(74,33,53,0.06)] flex items-center gap-1.5">
          <span className="text-[#880e4f] font-black tracking-tight text-base sm:text-lg">
            MSHOPPY
          </span>
          <span className="text-[#f06292] font-black tracking-wider text-xs sm:text-sm uppercase">
            SUPPLIER
          </span>
        </div>
      </header>

      {/* 2. Floating Centered Card Canvas */}
      <main className="relative z-10 w-full px-4 pt-1 sm:pt-3 pb-16 flex flex-col items-center">
        <div className="w-full max-w-[420px] bg-white rounded-[2.5rem] shadow-[0_20px_60px_rgba(74,33,53,0.09)] border border-white/90 p-7 sm:p-9 space-y-6">

          {/* Card Title & Subtitle */}
          <div className="text-center space-y-1">
            <h1 className="text-2xl sm:text-[28px] font-black tracking-tight text-[#3b1227]">
              Supplier Access
            </h1>
            <p className="text-xs sm:text-sm text-[#8a6575] font-medium">
              {activeTab === 'login'
                ? 'Secure shopping & seller portal for suppliers'
                : 'Create your supplier account in seconds'}
            </p>
          </div>

          {/* ============================================================ */}
          {/* SEGMENTED TOGGLE PILL: Login | Register (As in screenshot) */}
          {/* ============================================================ */}
          <div className="bg-[#ffeef2] p-1 rounded-full flex items-center">
            <button
              type="button"
              onClick={() => handleTabToggle('login')}
              className={`flex-1 py-2.5 rounded-full text-sm font-bold transition-all cursor-pointer text-center ${activeTab === 'login'
                ? 'bg-gradient-to-r from-[#d82a62] to-[#eb3678] text-white shadow-md shadow-pink-600/30'
                : 'text-[#6e3950] hover:text-[#d82a62]'
                }`}
            >
              Login
            </button>

            <button
              type="button"
              onClick={() => handleTabToggle('register')}
              className={`flex-1 py-2.5 rounded-full text-sm font-bold transition-all cursor-pointer text-center ${activeTab === 'register'
                ? 'bg-gradient-to-r from-[#d82a62] to-[#eb3678] text-white shadow-md shadow-pink-600/30'
                : 'text-[#6e3950] hover:text-[#d82a62]'
                }`}
            >
              Register
            </button>
          </div>

          {/* Feedback Alerts */}
          {approvalBanner && (
            <div
              className={`p-4 rounded-xl border text-xs space-y-1.5 animate-in fade-in ${
                approvalBanner.status === 'REJECTED'
                  ? 'bg-rose-50 border-rose-300 text-rose-800'
                  : 'bg-amber-50 border-amber-300 text-amber-900'
              }`}
            >
              <p className="font-black text-sm">{approvalBanner.title}</p>
              <p className="leading-relaxed">{approvalBanner.message}</p>
              {approvalBanner.reason && (
                <p className="font-bold bg-white/80 rounded-lg px-2.5 py-1.5 border border-rose-200">
                  Reason: {approvalBanner.reason}
                </p>
              )}
            </div>
          )}

          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-start gap-2.5 animate-in fade-in">
              <svg className="w-4 h-4 shrink-0 mt-0.5 text-red-500" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-start gap-2.5 animate-in fade-in">
              <svg className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
              </svg>
              <span>{successMessage}</span>
            </div>
          )}

          {/* ============================================================ */}
          {/* TAB CONTENT A: SUPPLIER EMAIL LOGIN ONLY */}
          {/* ============================================================ */}
          {activeTab === 'login' && (
            <form onSubmit={handleEmailLogin} className="space-y-4 pt-1 animate-in fade-in duration-200">
              <div className="space-y-1.5">
                <label className="text-xs sm:text-[13px] font-bold text-[#3b1227] block">
                  Supplier Email
                </label>
                <input
                  type="email"
                  placeholder="supplier@mshoppy.com"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setErrorMessage(''); }}
                  className="w-full h-12 px-4 text-sm rounded-2xl border border-slate-200/90 focus:border-[#d82a62] focus:ring-2 focus:ring-pink-100 outline-none transition bg-white text-slate-800 placeholder-slate-400"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs sm:text-[13px] font-bold text-[#3b1227] block">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (onNavigate) {
                        onNavigate('/forgot-password');
                      } else {
                        navigate('/forgot-password', { state: { from: '/supplier/auth/login' } });
                      }
                    }}
                    className="text-xs text-[#9e003f] hover:text-[#7e0032] font-semibold hover:underline cursor-pointer transition"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showLoginPassword ? "text" : "password"}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); setErrorMessage(''); }}
                    className="w-full h-12 pl-4 pr-11 text-sm rounded-2xl border border-slate-200/90 focus:border-[#d82a62] focus:ring-2 focus:ring-pink-100 outline-none transition bg-white text-slate-800 placeholder-slate-400"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#d82a62] p-1.5 cursor-pointer transition-colors focus:outline-none"
                    title={showLoginPassword ? "Hide password" : "Show password"}
                    aria-label={showLoginPassword ? "Hide password" : "Show password"}
                  >
                    {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Primary CTA Button matching the deep crimson button in screenshot */}
              <button
                type="submit"
                disabled={isLoading}
                className="w-full h-12 bg-[#9e003f] hover:bg-[#860035] text-white font-bold rounded-2xl shadow-md shadow-pink-950/20 transition disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2 text-sm sm:text-base mt-2 active:scale-[0.99]"
              >
                {isLoading ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                    Signing in...
                  </>
                ) : (
                  'Secure Login'
                )}
              </button>

            </form>
          )}

          {/* ============================================================ */}
          {/* TAB CONTENT B: SUPPLIER REGISTRATION FORM */}
          {/* Only 4 Fields: Full Name, Phone, Email, Password */}
          {/* ============================================================ */}
          {activeTab === 'register' && (
            <form onSubmit={handleRegisterSubmit} className="space-y-4 animate-in fade-in duration-200">

              {/* Full Name */}
              <div className="space-y-1.5">
                <label className="text-xs sm:text-[13px] font-bold text-[#3b1227] block">
                  Full Name
                </label>
                <input
                  type="text"
                  name="fullName"
                  placeholder="e.g. Rahul Sharma"
                  value={regData.fullName}
                  onChange={handleRegChange}
                  className="w-full h-12 px-4 text-sm rounded-2xl border border-slate-200/90 focus:border-[#d82a62] focus:ring-2 focus:ring-pink-100 outline-none transition bg-white text-slate-800 placeholder-slate-400"
                  required
                />
              </div>

              {/* Mobile Number */}
              <div className="space-y-1.5">
                <label className="text-xs sm:text-[13px] font-bold text-[#3b1227] block">
                  Mobile Number
                </label>
                <div className="relative flex rounded-2xl border border-slate-200/90 focus-within:border-[#d82a62] focus-within:ring-2 focus-within:ring-pink-100 overflow-hidden bg-white">
                  <div className="bg-slate-50 px-3.5 flex items-center border-r border-slate-200/90 text-xs font-bold text-slate-700 select-none">
                    🇮🇳 +91
                  </div>
                  <input
                    type="tel"
                    name="phone"
                    placeholder="Enter 10-digit number"
                    value={regData.phone}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                      setRegData((prev) => ({ ...prev, phone: digits }));
                      setErrorMessage('');
                    }}
                    className="w-full h-12 px-3 text-sm font-semibold tracking-wider outline-none text-slate-800 placeholder-slate-400"
                    maxLength={10}
                    required
                  />
                </div>
              </div>

              {/* Supplier Email */}
              <div className="space-y-1.5">
                <label className="text-xs sm:text-[13px] font-bold text-[#3b1227] block">
                  Supplier Email
                </label>
                <input
                  type="email"
                  name="email"
                  placeholder="supplier@mshoppy.com"
                  value={regData.email}
                  onChange={handleRegChange}
                  className="w-full h-12 px-4 text-sm rounded-2xl border border-slate-200/90 focus:border-[#d82a62] focus:ring-2 focus:ring-pink-100 outline-none transition bg-white text-slate-800 placeholder-slate-400"
                  required
                />
              </div>

              {/* Password */}
              <div className="space-y-1.5">
                <label className="text-xs sm:text-[13px] font-bold text-[#3b1227] block">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showRegisterPassword ? "text" : "password"}
                    name="password"
                    placeholder="••••••••"
                    value={regData.password}
                    onChange={handleRegChange}
                    className="w-full h-12 pl-4 pr-11 text-sm rounded-2xl border border-slate-200/90 focus:border-[#d82a62] focus:ring-2 focus:ring-pink-100 outline-none transition bg-white text-slate-800 placeholder-slate-400"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegisterPassword((prev) => !prev)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#d82a62] p-1.5 cursor-pointer transition-colors focus:outline-none"
                    title={showRegisterPassword ? "Hide password" : "Show password"}
                    aria-label={showRegisterPassword ? "Hide password" : "Show password"}
                  >
                    {showRegisterPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Agreement checkbox */}
              <label className="flex items-start gap-2.5 text-xs text-[#5f2b43] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={agreeTerms}
                  onChange={(e) => setAgreeTerms(e.target.checked)}
                  className="rounded text-[#9e003f] focus:ring-[#9e003f] mt-0.5"
                />
                <span>
                  I agree to the <span className="font-bold underline text-[#3b1227]">MShoppy Supplier Agreement</span> and Terms of Service.
                </span>
              </label>

              {/* Submit CTA Button */}
              <button
                type="submit"
                disabled={isLoading}
                className="w-full h-12 bg-[#9e003f] hover:bg-[#860035] text-white font-bold rounded-2xl shadow-md shadow-pink-950/20 transition disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2 text-sm sm:text-base mt-2 active:scale-[0.99]"
              >
                {isLoading ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                    Creating Account...
                  </>
                ) : (
                  'Secure Register'
                )}
              </button>

            </form>
          )}

        </div>
      </main>
    </div>
  );
}
