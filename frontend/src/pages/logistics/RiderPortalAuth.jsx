import { useState, useEffect } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { loginSuccess, logout } from '../../redux/userSlice';
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { auth } from '../../utils/firebase';
import { logisticsApi } from '../../services/logisticsApiService';
import AuthLayout from '../../components/layout/AuthLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';

export default function RiderPortalAuth() {
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();

  const [tab, setTab] = useState(location.pathname.includes('/register') ? 'register' : 'login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.resolve().then(() => {
      setTab(location.pathname.includes('/register') ? 'register' : 'login');
      setError('');
    });
  }, [location.pathname]);

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Rapido-style Rider Self-Registration state
  const [regForm, setRegForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    password: '',
    vehicleType: 'TWO_WHEELER',
    vehicleNumber: '',
    drivingLicenseNo: '',
    aadhaarLast4: '',
    upiId: '',
  });

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, loginEmail.trim(), loginPassword);
      const idToken = await cred.user.getIdToken();
      const res = await logisticsApi.portalLogin('RIDER');
      if (res.success && res.data?.user) {
        try {
          localStorage.setItem('riderToken', idToken);
        } catch {
          // ignore storage quota errors
        }
        dispatch(loginSuccess({ ...res.data.user, token: idToken }));
        toast.success('Welcome back, Delivery Partner!');
        navigate('/rider');
      }
    } catch (err) {
      await signOut(auth).catch(() => {});
      try {
        localStorage.removeItem('riderToken');
      } catch {
        // ignore
      }
      dispatch(logout());
      const msg = err.response?.data?.message || err.message || 'Rider login failed.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleSelfRegister = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, regForm.email.trim(), regForm.password);
      const idToken = await cred.user.getIdToken();
      const res = await logisticsApi.selfRegisterRider({
        fullName: regForm.fullName,
        phone: regForm.phone,
        email: regForm.email,
        vehicleType: regForm.vehicleType,
        vehicleNumber: regForm.vehicleNumber,
        drivingLicenseNo: regForm.drivingLicenseNo,
        aadhaarLast4: regForm.aadhaarLast4,
        upiId: regForm.upiId,
      });
      if (res.success && res.data?.profile) {
        try {
          localStorage.setItem('riderToken', idToken);
        } catch {
          // ignore storage quota errors
        }
        dispatch(loginSuccess({ ...res.data.profile, token: idToken }));
        toast.success('Rider KYC submitted! Redirecting to your verification status...');
        navigate('/rider');
      }
    } catch (err) {
      await signOut(auth).catch(() => {});
      try {
        localStorage.removeItem('riderToken');
      } catch {
        // ignore
      }
      dispatch(logout());
      const msg = err.response?.data?.message || err.message || 'Registration failed.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const loginForm = (
    <form onSubmit={handleLogin} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="rider-email">Rider Email</Label>
        <Input
          id="rider-email"
          type="email"
          required
          value={loginEmail}
          onChange={(e) => setLoginEmail(e.target.value)}
          placeholder="rider@mshoppy.in"
          className="h-11 rounded-xl"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="rider-password">Password</Label>
        <Input
          id="rider-password"
          type="password"
          autoComplete="current-password"
          required
          value={loginPassword}
          onChange={(e) => setLoginPassword(e.target.value)}
          placeholder="••••••••"
          className="h-11 rounded-xl"
        />
      </div>
      {error && !loading && (
        <p className="text-xs text-red-600 font-semibold text-center">{error}</p>
      )}
      <Button
        type="submit"
        disabled={loading}
        className="w-full h-11 rounded-xl bg-[#b7004d] hover:bg-[#96003f] text-white font-bold cursor-pointer"
      >
        {loading ? 'Signing In...' : 'Start Delivery Shift'}
      </Button>
      <div className="pt-2 flex items-center justify-between text-xs text-gray-500">
        <Link to="/logistics/login" className="font-semibold text-indigo-600 hover:underline">
          Hub Manager Login ➔
        </Link>
        <Link to="/track" className="font-semibold text-gray-700 hover:underline">
          Track Parcel (AWB)
        </Link>
      </div>
    </form>
  );

  const registerForm = (
    <form onSubmit={handleSelfRegister} className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5">
        <Input required placeholder="Full Name *" value={regForm.fullName} onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })} className="h-10 text-xs rounded-xl" />
        <Input required placeholder="Mobile Number *" value={regForm.phone} onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })} className="h-10 text-xs rounded-xl" />
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <Input required type="email" placeholder="Email Address *" value={regForm.email} onChange={(e) => setRegForm({ ...regForm, email: e.target.value })} className="h-10 text-xs rounded-xl" />
        <Input required type="password" minLength={6} placeholder="Password (min 6) *" value={regForm.password} onChange={(e) => setRegForm({ ...regForm, password: e.target.value })} className="h-10 text-xs rounded-xl" />
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <select
          value={regForm.vehicleType}
          onChange={(e) => setRegForm({ ...regForm, vehicleType: e.target.value })}
          className="h-10 text-xs border border-gray-300 rounded-xl px-2.5 bg-white"
        >
          <option value="TWO_WHEELER">Bike / Scooter</option>
          <option value="ELECTRIC_SCOOTER">Electric Scooter</option>
          <option value="THREE_WHEELER">Three Wheeler EV</option>
          <option value="MINI_VAN">Mini Cargo Van</option>
        </select>
        <Input required placeholder="Vehicle No (DL01AB1234) *" value={regForm.vehicleNumber} onChange={(e) => setRegForm({ ...regForm, vehicleNumber: e.target.value })} className="h-10 text-xs rounded-xl uppercase" />
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <Input required placeholder="Driving License No *" value={regForm.drivingLicenseNo} onChange={(e) => setRegForm({ ...regForm, drivingLicenseNo: e.target.value })} className="h-10 text-xs rounded-xl uppercase" />
        <Input maxLength={4} placeholder="Aadhaar Last 4 Digits" value={regForm.aadhaarLast4} onChange={(e) => setRegForm({ ...regForm, aadhaarLast4: e.target.value })} className="h-10 text-xs rounded-xl" />
      </div>
      <Input placeholder="UPI ID for Daily Payouts (e.g. name@upi)" value={regForm.upiId} onChange={(e) => setRegForm({ ...regForm, upiId: e.target.value })} className="h-10 text-xs rounded-xl" />

      {error && !loading && (
        <p className="text-xs text-red-600 font-semibold text-center">{error}</p>
      )}
      <Button
        type="submit"
        disabled={loading}
        className="w-full h-11 rounded-xl bg-[#b7004d] hover:bg-[#96003f] text-white font-bold cursor-pointer"
      >
        {loading ? 'Submitting KYC Application...' : 'Register & Submit KYC'}
      </Button>
      <div className="pt-1 flex items-center justify-between text-xs text-gray-500">
        <Link to="/logistics/login" className="font-semibold text-indigo-600 hover:underline">
          Hub Manager Login ➔
        </Link>
        <Link to="/track" className="font-semibold text-gray-700 hover:underline">
          Track Parcel (AWB)
        </Link>
      </div>
    </form>
  );

  return (
    <AuthLayout
      title={tab === 'login' ? 'Courier Partner Login' : 'Join Delivery Fleet'}
      subtitle={tab === 'login' ? 'Sign in to access today’s Delivery Runsheet (DRS)' : 'Self-register with DL & vehicle details for Hub approval'}
      roleName="RIDER"
      loginContent={loginForm}
      registerContent={registerForm}
      activeTab={tab}
      onTabChange={(v) => { setTab(v); setError(''); }}
    />
  );
}
