import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { loginSuccess } from '../../redux/userSlice';
import { signInWithEmailAndPassword, createUserWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../../utils/firebase';
import { saveAffiliateSession } from '../../services/affiliateAuthService';
import { clearAffiliateApp, getAffiliateApp } from '../../services/affiliateSessionStore';
import axios from 'axios';
import AuthLayout from '../../components/layout/AuthLayout';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useGoogleAuth } from '../../hooks/useGoogleAuth';
import GoogleAuthButton from '@/components/ui/GoogleAuthButton';
import { Eye, EyeOff } from 'lucide-react';
import { API_V1_BASE } from '../../config/apiConfig';

export default function AffiliateLogin() {
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();

  const searchParams = new URLSearchParams(location.search);
  const redirectParam = searchParams.get('redirect') || '/affiliate-panel';

  const { loginWithGoogle, isLoading: googleLoading, error: googleError } = useGoogleAuth('AFFILIATE', redirectParam);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Register form state
  const [registerName, setRegisterName] = useState('');
  const [registerEmail, setRegisterEmail] = useState('');
  const [registerPassword, setRegisterPassword] = useState('');
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);
  const [referralTag, setReferralTag] = useState('');

  const handleAuth = async (e, isRegistering) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      let userCredential;
      const email = isRegistering ? registerEmail : loginEmail;
      const password = isRegistering ? registerPassword : loginPassword;
      const fullName = isRegistering ? registerName : undefined;

      if (isRegistering) {
        userCredential = await createUserWithEmailAndPassword(auth, email, password);
      } else {
        userCredential = await signInWithEmailAndPassword(auth, email, password);
      }

      const firebaseUser = userCredential.user;
      const idToken = await firebaseUser.getIdToken();

      const apiBase = API_V1_BASE;
      const endpoint = isRegistering
        ? `${apiBase}/affiliate-auth/register`
        : `${apiBase}/affiliate-auth/login`;

      const response = await axios.post(
        endpoint,
        {
          firebaseUid: firebaseUser.uid,
          email: firebaseUser.email,
          fullName: fullName,
          referralCode: isRegistering ? referralTag : undefined
        },
        {
          headers: {
            Authorization: `Bearer ${idToken}`
          }
        }
      );

      const sessionToken = response.data?.token || idToken;

      const affiliateData = {
        ...response.data.user,
        role: 'AFFILIATE',
        kycStatus: response.data?.user?.kycStatus || 'NOT_SUBMITTED',
      };

      // Save to Redux & Affiliate Session Storage (single primary auth request — no duplicate /auth/affiliate-login call)
      dispatch(loginSuccess(affiliateData));
      saveAffiliateSession({
        token: sessionToken,
        user: affiliateData,
        stats: response.data?.stats || affiliateData.stats,
      });

      if (affiliateData.kycStatus === 'NOT_SUBMITTED') {
        clearAffiliateApp();
      }

      const existingKyc = getAffiliateApp();
      const currentKycStatus = affiliateData.kycStatus || existingKyc?.status || existingKyc?.kycStatus || 'NOT_SUBMITTED';

      if (currentKycStatus === 'Approved' || currentKycStatus === 'APPROVED') {
        navigate(redirectParam || '/affiliate-panel');
      } else if (
        currentKycStatus === 'Under Review' ||
        currentKycStatus === 'UNDER_REVIEW' ||
        currentKycStatus === 'Pending' ||
        currentKycStatus === 'PENDING' ||
        currentKycStatus === 'Rejected' ||
        currentKycStatus === 'REJECTED'
      ) {
        navigate('/affiliate-kyc-status');
      } else {
        navigate('/affiliate-kyc');
      }

    } catch (err) {
      console.error('Affiliate auth error:', err);
      if (err.code === 'auth/email-already-in-use') {
        setError('Email is already registered.');
      } else if (err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
        setError('Invalid Login Credentials!');
      } else if (err.code === 'auth/weak-password') {
        setError('Password must be at least 6 characters.');
      } else if (err.response?.data?.message || err.response?.data?.error) {
        setError(err.response.data.message || err.response.data.error);
      } else {
        setError(err.message || 'Authentication failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const loginForm = (
    <form onSubmit={(e) => handleAuth(e, false)} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="affiliate-login-email">Affiliate Email</Label>
        <Input 
          id="affiliate-login-email" 
          type="email" 
          placeholder="affiliate@mshoppy.com" 
          value={loginEmail}
          onChange={(e) => setLoginEmail(e.target.value)}
          required 
          className="h-12 px-4 text-base rounded-xl focus-visible:ring-[#b7004d]/30"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="affiliate-login-password">Password</Label>
        <div className="relative">
          <Input 
            id="affiliate-login-password" 
            type={showLoginPassword ? "text" : "password"} 
            placeholder="••••••••" 
            value={loginPassword}
            onChange={(e) => setLoginPassword(e.target.value)}
            required 
            className="h-12 px-4 pr-11 text-base rounded-xl focus-visible:ring-[#b7004d]/30"
          />
          <button
            type="button"
            onClick={() => setShowLoginPassword(!showLoginPassword)}
            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#b7004d] p-1 cursor-pointer transition-colors"
            title={showLoginPassword ? "Hide password" : "Show password"}
          >
            {showLoginPassword ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
          </button>
        </div>
        <div className="flex justify-end pt-1">
          <button 
            type="button" 
            onClick={() => navigate('/forgot-password?from=/affiliate-login')} 
            className="text-xs font-bold text-[#b7004d] hover:underline cursor-pointer"
          >
            Forgot Password?
          </button>
        </div>
      </div>
      {(error || googleError) && !loading && !googleLoading && (
        <p className="text-xs text-red-600 font-semibold text-center">{error || googleError}</p>
      )}
      <Button type="submit" disabled={loading || googleLoading} className="w-full bg-[#b7004d] hover:bg-[#ff7293] text-white rounded-xl py-5 shadow-md cursor-pointer transition-all">
        {loading ? 'Logging in...' : 'Affiliate Login'}
      </Button>

      <GoogleAuthButton 
        onClick={loginWithGoogle} 
        isLoading={googleLoading} 
        label="Continue with Google" 
      />
    </form>
  );

  const registerForm = (
    <form onSubmit={(e) => handleAuth(e, true)} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="affiliate-register-name">Full Name</Label>
        <Input 
          id="affiliate-register-name" 
          type="text" 
          placeholder="Your Full Name / Creator Name" 
          value={registerName}
          onChange={(e) => setRegisterName(e.target.value)}
          required 
          className="h-12 px-4 text-base rounded-xl focus-visible:ring-[#b7004d]/30"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="affiliate-register-email">Affiliate Email</Label>
        <Input 
          id="affiliate-register-email" 
          type="email" 
          placeholder="affiliate@mshoppy.com" 
          value={registerEmail}
          onChange={(e) => setRegisterEmail(e.target.value)}
          required 
          className="h-12 px-4 text-base rounded-xl focus-visible:ring-[#b7004d]/30"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="affiliate-register-password">Password</Label>
        <div className="relative">
          <Input 
            id="affiliate-register-password" 
            type={showRegisterPassword ? "text" : "password"} 
            placeholder="••••••••" 
            value={registerPassword}
            onChange={(e) => setRegisterPassword(e.target.value)}
            required 
            className="h-12 px-4 pr-11 text-base rounded-xl focus-visible:ring-[#b7004d]/30"
          />
          <button
            type="button"
            onClick={() => setShowRegisterPassword(!showRegisterPassword)}
            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#b7004d] p-1 cursor-pointer transition-colors"
            title={showRegisterPassword ? "Hide password" : "Show password"}
          >
            {showRegisterPassword ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
          </button>
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="affiliate-register-referral">Custom Referral Tag (Optional)</Label>
        <Input 
          id="affiliate-register-referral" 
          type="text" 
          placeholder="e.g. MSHOPPYVIP" 
          value={referralTag}
          onChange={(e) => setReferralTag(e.target.value.toUpperCase())}
          className="h-12 px-4 text-base rounded-xl focus-visible:ring-[#b7004d]/30"
        />
      </div>
      {(error || googleError) && !loading && !googleLoading && (
        <p className="text-xs text-red-600 font-semibold text-center">{error || googleError}</p>
      )}
      <Button type="submit" disabled={loading || googleLoading} className="w-full bg-[#b7004d] hover:bg-[#ff7293] text-white rounded-xl py-5 shadow-md cursor-pointer transition-all">
        {loading ? 'Registering...' : 'Register as Affiliate'}
      </Button>

      <GoogleAuthButton 
        onClick={loginWithGoogle} 
        isLoading={googleLoading} 
        label="Sign up with Google" 
      />
    </form>
  );

  return (
    <AuthLayout
      title="Affiliate Access"
      subtitle="Secure portal for affiliate partners & creators"
      roleName="AFFILIATE"
      loginContent={loginForm}
      registerContent={registerForm}
    />
  );
}
