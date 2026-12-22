import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Truck, Search, KeyRound, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { logisticsApi } from '../../services/logisticsApiService';
import ShipmentStatusBadge from '../../components/admin/logistics/ShipmentStatusBadge';
import { toast } from 'sonner';

export default function PublicTrackingPage() {
  const { awb: routeAwb } = useParams();
  const navigate = useNavigate();

  const [awbInput, setAwbInput] = useState(routeAwb || '');
  const [tracking, setTracking] = useState(null);
  const [loading, setLoading] = useState(false);
  const inFlightAwbRef = useRef(null);

  const fetchTracking = useCallback(async (targetAwb) => {
    const trimmed = (targetAwb || '').trim();
    if (!trimmed || inFlightAwbRef.current === trimmed) return;
    inFlightAwbRef.current = trimmed;
    try {
      setLoading(true);
      const res = await logisticsApi.publicTrackByAwb(trimmed);
      if (res.success) {
        setTracking(res.data);
      } else {
        setTracking(null);
        toast.error(res.message || 'Shipment not found for that AWB', { id: 'tracking-error' });
      }
    } catch (err) {
      setTracking(null);
      toast.error(err.response?.data?.message || 'Shipment not found for that AWB', { id: 'tracking-error' });
    } finally {
      inFlightAwbRef.current = null;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (routeAwb) {
      Promise.resolve().then(() => {
        setAwbInput(routeAwb);
        fetchTracking(routeAwb);
      });
    }
  }, [routeAwb, fetchTracking]);

  const handleSearch = (e) => {
    e.preventDefault();
    const trimmed = awbInput.trim();
    if (!trimmed) return;
    if (trimmed !== (routeAwb || '').trim()) {
      navigate(`/track/${encodeURIComponent(trimmed)}`);
    } else {
      fetchTracking(trimmed);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-pink-50 text-[#b7004d]">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <span className="font-black text-base text-gray-900">MShoppy Express</span>
            <span className="text-xs text-gray-500 block">Real-Time Shipment Tracking</span>
          </div>
        </Link>
        <div className="flex gap-3 text-xs font-bold">
          <Link to="/rider/login" className="text-gray-600 hover:text-[#b7004d]">Rider Portal</Link>
          <Link to="/logistics/login" className="text-gray-600 hover:text-[#b7004d]">Hub Login</Link>
        </div>
      </header>

      <main className="max-w-3xl w-full mx-auto p-6 space-y-6">
        <Card className="border border-gray-200 shadow-xs">
          <CardContent className="p-6 space-y-3">
            <h1 className="text-lg font-extrabold text-gray-900">Track Your Order by AWB or Shipment ID</h1>
            <form onSubmit={handleSearch} className="flex gap-2">
              <Input
                id="tracking-awb-input"
                name="awb"
                value={awbInput}
                onChange={(e) => setAwbInput(e.target.value)}
                placeholder="Enter AWB (e.g. DEL821285561) or SHP-..."
                className="h-11 rounded-xl flex-1 text-sm font-mono"
              />
              <Button type="submit" disabled={loading} className="h-11 px-6 rounded-xl bg-[#b7004d] hover:bg-[#96003f] text-white gap-1.5">
                <Search className="w-4 h-4" /> Track
              </Button>
            </form>
          </CardContent>
        </Card>

        {tracking && (
          <div className="space-y-5">
            <Card className="border border-gray-200 shadow-xs">
              <CardContent className="p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-4">
                  <div>
                    <div className="text-xs text-gray-500">AWB: <strong className="font-mono text-gray-900">{tracking.awbNumber}</strong> • {tracking.shipmentNumber}</div>
                    <h2 className="text-base font-extrabold text-gray-900 mt-1">
                      {tracking.partner?.name || 'MShoppy Velocity'} ({tracking.shippingMode})
                    </h2>
                    <p className="text-xs text-gray-500">
                      Origin: {tracking.originHub?.city} ➔ Destination: {tracking.destinationSummary?.city} ({tracking.destinationSummary?.pincode})
                    </p>
                  </div>
                  <div className="text-right space-y-1">
                    <ShipmentStatusBadge status={tracking.status} />
                    <div className="text-xs font-bold text-gray-700">
                      {tracking.paymentMethod === 'COD' ? `Cash on Delivery: ₹${tracking.codAmount}` : 'Prepaid'}
                    </div>
                  </div>
                </div>

                {/* Delivery OTP Section (When OUT_FOR_DELIVERY) */}
                {tracking.status === 'OUT_FOR_DELIVERY' && (
                  <div className="p-4 rounded-2xl bg-pink-50 border border-pink-200 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-[#b7004d]">
                      <KeyRound className="w-4 h-4" />
                      4-Digit Delivery OTP Required at Doorstep
                    </div>
                    <p className="text-xs text-gray-700">
                      Open your order in your account to view its delivery OTP. Share the code with the rider when you receive your parcel.
                    </p>
                  </div>
                )}

                {tracking.proofOfDelivery && (
                  <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center gap-2.5 text-xs text-emerald-900">
                    <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                    <span>
                      Delivered to <strong>{tracking.proofOfDelivery.receiverName}</strong> ({tracking.proofOfDelivery.receiverRelation}){tracking.proofOfDelivery.otpVerified && ' • OTP verified'}
                    </span>
                  </div>
                )}

                {/* Tracking Timeline */}
                <div className="space-y-3 pt-2">
                  <h3 className="text-xs font-extrabold text-gray-700 uppercase">Shipment Journey</h3>
                  <div className="space-y-3 pl-3 border-l-2 border-pink-200">
                    {(tracking.trackingEvents || []).map((ev, idx) => (
                      <div key={idx} className="relative pl-4">
                        <span className="absolute -left-[9px] top-1 w-3.5 h-3.5 rounded-full bg-[#b7004d] border-2 border-white" />
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-gray-900">{ev.status.replace(/_/g, ' ')}</span>
                          <span className="text-[11px] text-gray-400">{new Date(ev.eventTime).toLocaleString('en-IN')}</span>
                        </div>
                        <p className="text-xs text-gray-600">{ev.description}</p>
                        {ev.location && <p className="text-[11px] text-gray-400">📍 {ev.location}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </main>
    </div>
  );
}
