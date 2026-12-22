import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { loginSuccess, logout } from '../../redux/userSlice';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { auth } from '../../utils/firebase';
import { logisticsApi } from '../../services/logisticsApiService';
import AuthLayout from '../../components/layout/AuthLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';

export default function LogisticsPortalLogin() {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const idToken = await cred.user.getIdToken();
      const res = await logisticsApi.portalLogin('HUB_MANAGER');
      if (res.success && res.data?.user) {
        try {
          localStorage.setItem('logisticsToken', idToken);
        } catch {
          // ignore storage quota errors
        }
        dispatch(loginSuccess({ ...res.data.user, token: idToken }));
        toast.success('Welcome to MShoppy Logistics Hub Control Tower!');
        navigate('/logistics');
      }
    } catch (err) {
      await signOut(auth).catch(() => {});
      try {
        localStorage.removeItem('logisticsToken');
      } catch {
        // ignore
      }
      dispatch(logout());
      const msg = err.response?.data?.message || err.message || 'Login failed.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const loginForm = (
    <form onSubmit={handleLogin} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="hub-email">Hub Manager / Logistics Email</Label>
        <Input
          id="hub-email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="hubmanager@mshoppy.in"
          className="h-11 rounded-xl"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="hub-password">Password</Label>
        <Input
          id="hub-password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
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
        {loading ? 'Authenticating Hub Access...' : 'Sign In to Logistics Hub'}
      </Button>
      <div className="pt-2 flex items-center justify-between text-xs text-gray-500">
        <Link to="/rider/login" className="font-semibold text-[#b7004d] hover:underline">
          Courier Boy / Rider Login ➔
        </Link>
        <Link to="/track" className="font-semibold text-indigo-600 hover:underline">
          Track Parcel (AWB)
        </Link>
      </div>
    </form>
  );

  return (
    <AuthLayout
      title="Logistics Hub Access"
      subtitle="Standalone Dispatch, Runsheets (DRS), Fleet & COD Control Tower"
      roleName="LOGISTICS"
      loginContent={loginForm}
    />
  );
}
