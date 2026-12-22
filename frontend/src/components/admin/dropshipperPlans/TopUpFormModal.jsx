import { useState, useEffect } from 'react';
import { X, PackagePlus, Loader2, Check } from 'lucide-react';

const INITIAL_FORM = {
  name: '',
  extraProducts: '50',
  price: '',
  isActive: true,
};

const getInitialForm = (initialData) => {
  if (!initialData) return INITIAL_FORM;
  return {
    name: initialData.name || '',
    extraProducts: initialData.extraProducts ?? '50',
    price: initialData.price ?? '',
    isActive: initialData.isActive !== false,
  };
};

export default function TopUpFormModal({
  isOpen,
  onClose,
  onSubmit,
  initialData = null,
  isSubmitting = false,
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
      nextErrors.name = 'Pack name is required';
    }
    const extraNum = Number(formData.extraProducts);
    if (
      formData.extraProducts === '' ||
      !Number.isInteger(extraNum) ||
      extraNum < 1
    ) {
      nextErrors.extraProducts = 'Enter a whole number of at least 1';
    }
    const priceNum = Number(formData.price);
    if (formData.price === '' || Number.isNaN(priceNum) || priceNum < 0) {
      nextErrors.price = 'Enter a valid price (0 or more)';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validate()) return;

    onSubmit({
      name: formData.name.trim(),
      extraProducts: parseInt(formData.extraProducts, 10),
      price: Number(formData.price),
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
      <div className="bg-white rounded-2xl border border-gray-100 shadow-2xl w-full max-w-md overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-gray-50/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-100 flex items-center justify-center">
              <PackagePlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900">
                {isEdit ? 'Edit Top-Up Pack' : 'Create Top-Up Pack'}
              </h3>
              <p className="text-xs text-gray-500">
                One-time add-on pack for extra dropshipper product slots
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
              Pack Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => handleChange('name', e.target.value)}
              placeholder="e.g. +50 Product Booster"
              className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white focus:outline-none focus:ring-2 focus:ring-[#b7004d]/20 focus:border-[#b7004d] transition-colors ${
                errors.name ? 'border-rose-300 bg-rose-50/30' : 'border-gray-200'
              }`}
            />
            {errors.name && (
              <p className="text-xs text-rose-600 mt-1">{errors.name}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                Extra Products <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={formData.extraProducts}
                onChange={(e) => handleChange('extraProducts', e.target.value)}
                placeholder="50"
                className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white focus:outline-none focus:ring-2 focus:ring-[#b7004d]/20 focus:border-[#b7004d] transition-colors ${
                  errors.extraProducts ? 'border-rose-300 bg-rose-50/30' : 'border-gray-200'
                }`}
              />
              {errors.extraProducts && (
                <p className="text-xs text-rose-600 mt-1">{errors.extraProducts}</p>
              )}
            </div>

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
                placeholder="199"
                className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white focus:outline-none focus:ring-2 focus:ring-[#b7004d]/20 focus:border-[#b7004d] transition-colors ${
                  errors.price ? 'border-rose-300 bg-rose-50/30' : 'border-gray-200'
                }`}
              />
              {errors.price && (
                <p className="text-xs text-rose-600 mt-1">{errors.price}</p>
              )}
            </div>
          </div>

          <label className="flex items-center justify-between p-3.5 rounded-xl border border-gray-200 bg-gray-50/50 cursor-pointer select-none">
            <div>
              <span className="block text-xs font-bold text-gray-800">Active Pack</span>
              <span className="block text-[11px] text-gray-500">
                Make this pack available for dropshippers to purchase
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
              {isEdit ? 'Save Changes' : 'Create Pack'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
