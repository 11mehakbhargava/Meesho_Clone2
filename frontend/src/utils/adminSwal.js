import Swal from 'sweetalert2';

const BRAND_CONFIRM = '#b7004d';
const DANGER_CONFIRM = '#e11d48';
const CANCEL_COLOR = '#64748b';

export async function confirmAction({
  title = 'Are you sure?',
  text = '',
  confirmButtonText = 'Yes, continue',
  cancelButtonText = 'Cancel',
  icon = 'warning',
  danger = false,
} = {}) {
  const result = await Swal.fire({
    title,
    text,
    icon,
    showCancelButton: true,
    confirmButtonText,
    cancelButtonText,
    confirmButtonColor: danger ? DANGER_CONFIRM : BRAND_CONFIRM,
    cancelButtonColor: CANCEL_COLOR,
    reverseButtons: true,
    focusCancel: danger,
    customClass: {
      popup: 'rounded-2xl font-sans',
      title: 'text-lg font-bold text-gray-900',
      htmlContainer: 'text-sm text-gray-600',
      confirmButton: 'rounded-xl text-xs font-semibold px-4 py-2.5',
      cancelButton: 'rounded-xl text-xs font-semibold px-4 py-2.5',
    },
  });
  return result.isConfirmed;
}

export async function promptInput({
  title = 'Enter details',
  text = '',
  inputPlaceholder = '',
  inputValue = '',
  confirmButtonText = 'Submit',
  cancelButtonText = 'Cancel',
  requiredMessage = 'This field is required.',
} = {}) {
  const result = await Swal.fire({
    title,
    text,
    input: 'textarea',
    inputValue,
    inputPlaceholder,
    showCancelButton: true,
    confirmButtonText,
    cancelButtonText,
    confirmButtonColor: BRAND_CONFIRM,
    cancelButtonColor: CANCEL_COLOR,
    reverseButtons: true,
    inputValidator: (value) => {
      if (!value || !value.trim()) {
        return requiredMessage;
      }
      return undefined;
    },
    customClass: {
      popup: 'rounded-2xl font-sans',
      title: 'text-lg font-bold text-gray-900',
      htmlContainer: 'text-sm text-gray-600',
      input: 'text-sm rounded-xl border-gray-200',
      confirmButton: 'rounded-xl text-xs font-semibold px-4 py-2.5',
      cancelButton: 'rounded-xl text-xs font-semibold px-4 py-2.5',
    },
  });
  if (!result.isConfirmed) return null;
  return result.value?.trim() || null;
}

export default Swal;
