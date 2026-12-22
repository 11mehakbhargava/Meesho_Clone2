import { useState, useEffect } from 'react';
import { X, Crown, Loader2, Check } from 'lucide-react';

const INITIAL_FORM = {
  name: '',
  description: '',
  price: '',
  billingCycle: 'MONTHLY',
  maxProducts: '100',
  withdrawalCommissionPct: '',
  isActive: true,
};

const getInitialForm = (initialData) => {
  if (!initialData) return INITIAL_FORM;
  return {
    name: initialData.name || '',
    description: initialData.description || '',
    price: initialData.price ?? '',
    billingCycle: initialData.billingCycle || 'MONTHLY',
    maxProducts: initialData.maxProducts ?? '100',
    withdrawalCommissionPct:
      initialData.withdrawalCommissionPct === null ||
      initialData.withdrawalCommissionPct === undefined
        ? ''
        : String(initialData.withdrawalCommissionPct),
    isActive: initialData.isActive !== false,
  };
};

export default function PlanFormModal({
  isOpen,
  onClose,
  onSubmit,
  initialData = null,
  isSubmitting = false,
  globalCommissionPct = 0,
}) {
  const isEdit = Boolean(initialData?.id);
  const [formData, setFormData] = useState(() => getInitialForm(initialData));
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const validate = () => {
    const nextErrors = {};
    if (!formData.name.trim()) {
      nextErrors.name = 'Plan name is required';
    }
    const priceNum = Number(formData.price);
    if (formData.price === '' || Number.isNaN(priceNum) || priceNum < 0) {
      nextErrors.price = 'Enter a valid price (0 or more)';
    }
    const maxProdNum = Number(formData.maxProducts);
    if (
      formData.maxProducts === '' ||
      !Number.isInteger(maxProdNum) ||
      maxProdNum < 1
    ) {
      nextErrors.maxProducts = 'Enter a whole number of at least 1';
    }
    if (formData.withdrawalCommissionPct !== '') {
      const pctNum = Number(formData.withdrawalCommissionPct);
      if (Number.isNaN(pctNum) || pctNum < 0 || pctNum > 50) {
        nextErrors.withdrawalCommissionPct = 'Commission override must be between 0% and 50%';
      }
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validate()) return;

    onSubmit({
      name: formData.name.trim(),
      description: formData.description.trim(),
      price: Number(formData.price),
      billingCycle: formData.billingCycle,
      maxProducts: parseInt(formData.maxProducts, 10),
      withdrawalCommissionPct:
        formData.withdrawalCommissionPct === ''
          ? null
          : Number(formData.withdrawalCommissionPct),
      isActive: Boolean(formData.isActive),
    });
  };

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: null }));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div className="bg-white rounded-2xl border border-gray-100 shadow-2xl w-full max-w-lg overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-gray-50/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-pink-50 text-[#b7004d] border border-pink-100 flex items-center justify-center">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900">
                {isEdit ? 'Edit Dropshipper Plan' : 'Create Dropshipper Plan'}
              </h3>
              <p className="text-xs text-gray-500">
                Configure pricing, product quota, and optional withdrawal commission override
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="p-2 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer disabled:opacity-50"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">
              Plan Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => handleChange('name', e.target.value)}
              placeholder="e.g. Starter, Growth, Enterprise"
              className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white focus:outline-none focus:ring-2 focus:ring-[#b7004d]/20 focus:border-[#b7004d] transition-colors ${
                errors.name ? 'border-rose-300 bg-rose-50/30' : 'border-gray-200'
              }`}
            />
            {errors.name && (
              <p className="text-xs text-rose-600 mt-1">{errors.name}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">
              Description
            </label>
            <textarea
              rows={2}
              value={formData.description}
              onChange={(e) => handleChange('description', e.target.value)}
              placeholder="Short summary of what dropshippers get with this plan..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#b7004d]/20 focus:border-[#b7004d] transition-colors resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                Price (₹) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={formData.price}
                onChange={(e) => handleChange('price', e.target.value)}
                placeholder="499"
                className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white focus:outline-none focus:ring-2 focus:ring-[#b7004d]/20 focus:border-[#b7004d] transition-colors ${
                  errors.price ? 'border-rose-300 bg-rose-50/30' : 'border-gray-200'
                }`}
              />
              {errors.price && (
                <p className="text-xs text-rose-600 mt-1">{errors.price}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                Billing Cycle <span className="text-rose-500">*</span>
              </label>
              <select
                value={formData.billingCycle}
                onChange={(e) => handleChange('billingCycle', e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#b7004d]/20 focus:border-[#b7004d] transition-colors"
              >
                <option value="MONTHLY">Monthly</option>
                <option value="YEARLY">Yearly</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                Max Products <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={formData.maxProducts}
                onChange={(e) => handleChange('maxProducts', e.target.value)}
                placeholder="100"
                className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white focus:outline-none focus:ring-2 focus:ring-[#b7004d]/20 focus:border-[#b7004d] transition-colors ${
                  errors.maxProducts ? 'border-rose-300 bg-rose-50/30' : 'border-gray-200'
                }`}
              />
              {errors.maxProducts && (
                <p className="text-xs text-rose-600 mt-1">{errors.maxProducts}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                Withdrawal Commission Override (%)
              </label>
              <input
                type="number"
                min="0"
                max="50"
                step="0.1"
                value={formData.withdrawalCommissionPct}
                onChange={(e) => handleChange('withdrawalCommissionPct', e.target.value)}
                placeholder={`Global Default (${globalCommissionPct}%)`}
                className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white focus:outline-none focus:ring-2 focus:ring-[#b7004d]/20 focus:border-[#b7004d] transition-colors ${
                  errors.withdrawalCommissionPct
                    ? 'border-rose-300 bg-rose-50/30'
                    : 'border-gray-200'
                }`}
              />
              {errors.withdrawalCommissionPct ? (
                <p className="text-xs text-rose-600 mt-1">{errors.withdrawalCommissionPct}</p>
              ) : (
                <p className="text-[11px] text-gray-400 mt-1">
                  Leave blank to use Global Default ({globalCommissionPct}%)
                </p>
              )}
            </div>
          </div>

          <label className="flex items-center justify-between p-3.5 rounded-xl border border-gray-200 bg-gray-50/50 cursor-pointer select-none">
            <div>
              <span className="block text-xs font-bold text-gray-800">Active Plan</span>
              <span className="block text-[11px] text-gray-500">
                Allow dropshippers to subscribe to this plan
              </span>
            </div>
            <div className="relative inline-flex items-center">
              <input
                type="checkbox"
                checked={formData.isActive}
                onChange={(e) => handleChange('isActive', e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-[#b7004d]/20 rounded-full peer peer-checked:bg-[#b7004d] transition-colors" />
              <div className="absolute left-0.5 top-0.5 w-5 h-5 bg-white rounded-full shadow-xs transition-transform peer-checked:translate-x-5" />
            </div>
          </label>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#b7004d] hover:bg-[#990040] rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-60"
            >
              {isSubmitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              {isEdit ? 'Save Changes' : 'Create Plan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
