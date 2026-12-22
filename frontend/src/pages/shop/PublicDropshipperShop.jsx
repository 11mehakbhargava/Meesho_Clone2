import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { getPublicDropshipperShopApi } from '../../services/dropshipperPlansService';
import { Store, ShoppingBag, ArrowLeft, Loader2, ShieldCheck } from 'lucide-react';

export default function PublicDropshipperShop() {
  const { slug } = useParams();
  const [loading, setLoading] = useState(true);
  const [shop, setShop] = useState(null);
  const [products, setProducts] = useState([]);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const loadShop = async () => {
      if (!slug) {
        if (isMounted) {
          setUnavailable(true);
          setLoading(false);
        }
        return;
      }

      setLoading(true);
      setUnavailable(false);
      try {
        const res = await getPublicDropshipperShopApi(slug);
        if (!isMounted) return;
        const resolvedShop = res?.shop || res?.data?.shop || (res?.data?.slug ? res.data : null);
        const resolvedProducts = res?.products || res?.data?.products || resolvedShop?.products || [];
        if (!resolvedShop) {
          setUnavailable(true);
        } else {
          setShop(resolvedShop);
          setProducts(Array.isArray(resolvedProducts) ? resolvedProducts : []);
        }
      } catch {
        if (isMounted) {
          setUnavailable(true);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadShop();
    return () => {
      isMounted = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f8f9fb] flex flex-col items-center justify-center p-6 space-y-3">
        <Loader2 className="w-9 h-9 animate-spin text-[#b7004d]" />
        <p className="text-sm font-semibold text-gray-600">Loading storefront...</p>
      </div>
    );
  }

  if (unavailable || !shop) {
    return (
      <div className="min-h-screen bg-[#f8f9fb] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-pink-100 shadow-lg p-8 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-pink-50 text-[#b7004d] flex items-center justify-center mx-auto">
            <Store className="w-8 h-8" />
          </div>
          <h1 className="text-xl font-black text-gray-900">Store Temporarily Unavailable</h1>
          <p className="text-sm text-gray-600 leading-relaxed">
            This storefront is currently offline, expired, or does not exist. Please check the link or explore our main marketplace.
          </p>
          <Link
            to="/user-home"
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-[#b7004d] hover:bg-[#92003d] text-white text-sm font-bold shadow-md shadow-[#b7004d]/20 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
        </div>
      </div>
    );
  }

  const shopName = shop.shopName || shop.name || 'Hosted Storefront';
  const bannerUrl = shop.bannerUrl || '';
  const logoUrl = shop.logoUrl || '';

  return (
    <div className="min-h-screen bg-[#f8f9fb] pb-16">
      {/* Top slim bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-gray-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            {logoUrl ? (
              <img src={logoUrl} alt={shopName} className="w-8 h-8 rounded-xl object-cover border border-pink-100" />
            ) : (
              <div className="w-8 h-8 rounded-xl bg-[#b7004d] text-white flex items-center justify-center shrink-0">
                <Store className="w-4 h-4" />
              </div>
            )}
            <span className="font-black text-sm sm:text-base text-gray-900 truncate">{shopName}</span>
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <ShieldCheck className="w-3 h-3" />
              Verified Store
            </span>
          </div>
          <Link
            to="/user-home"
            className="text-xs font-bold text-gray-600 hover:text-[#b7004d] flex items-center gap-1 transition shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>MShoppy Home</span>
          </Link>
        </div>
      </header>

      {/* Hero Banner */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <div className="relative rounded-3xl overflow-hidden bg-gradient-to-r from-[#4a2135] via-[#7c1d44] to-[#b7004d] text-white shadow-md">
          {bannerUrl && (
            <img
              src={bannerUrl}
              alt={`${shopName} banner`}
              className="absolute inset-0 w-full h-full object-cover opacity-35"
            />
          )}
          <div className="relative z-10 p-6 sm:p-10 flex flex-col sm:flex-row items-start sm:items-center gap-5">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={shopName}
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border-2 border-white/80 shadow-lg bg-white shrink-0"
              />
            ) : (
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-white/15 backdrop-blur-md border border-white/30 flex items-center justify-center shrink-0">
                <Store className="w-10 h-10 text-white" />
              </div>
            )}
            <div className="space-y-1.5">
              <h1 className="text-2xl sm:text-4xl font-black tracking-tight">{shopName}</h1>
              {shop.description && (
                <p className="text-sm text-pink-50/95 max-w-2xl leading-relaxed">{shop.description}</p>
              )}
              <div className="pt-1 flex items-center gap-3 text-xs font-semibold text-pink-100">
                <span className="inline-flex items-center gap-1">
                  <ShoppingBag className="w-3.5 h-3.5" />
                  {products.length} Product{products.length === 1 ? '' : 's'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Product Grid */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        {products.length === 0 ? (
          <div className="bg-white rounded-3xl border border-gray-100 p-14 text-center space-y-2 shadow-xs">
            <ShoppingBag className="w-9 h-9 text-gray-300 mx-auto" />
            <h2 className="text-base font-bold text-gray-800">No products listed yet</h2>
            <p className="text-xs text-gray-500">This store is stocking up. Please check back soon!</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
            {products.map((item) => {
              const prod = item.product || item;
              const productId = item.productId || prod.id;
              const title = prod.title || prod.name || item.title || 'Featured Product';
              const img = Array.isArray(prod.images)
                ? prod.images[0]
                : prod.images || item.image || '/placeholder.png';
              const price = Number(item.sellingPrice ?? prod.price ?? 0);
              const mrp = Number(prod.mrp ?? 0);

              return (
                <Link
                  key={item.id || productId}
                  to={`/product?id=${encodeURIComponent(productId)}`}
                  className="bg-white rounded-2xl border border-gray-100 overflow-hidden shadow-xs hover:shadow-md hover:border-pink-200 transition-all group flex flex-col"
                >
                  <div className="aspect-square bg-gray-50 overflow-hidden">
                    <img
                      src={img}
                      alt={title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-2">
                    <h3 className="text-xs sm:text-sm font-bold text-gray-800 line-clamp-2 group-hover:text-[#b7004d] transition-colors">
                      {title}
                    </h3>
                    <div className="flex items-baseline gap-2">
                      <span className="text-base font-black text-gray-900">
                        ₹{price.toLocaleString('en-IN')}
                      </span>
                      {mrp > price && (
                        <span className="text-xs text-gray-400 line-through">
                          ₹{mrp.toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
