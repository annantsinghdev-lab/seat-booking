// Loads Razorpay's payment window the first time it is needed.
let loading;
function loadScript() {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = resolve;
    script.onerror = () => {
      loading = undefined; // allow another try
      script.remove();
      reject(new Error('Could not load the payment window. Check your connection and try again.'));
    };
    document.head.append(script);
  });
  return loading;
}

// The bank page opens in this same tab, so our page is left and loaded again afterwards.
// The unfinished order is kept here meanwhile. sessionStorage belongs to one tab.
const CHECKOUT_KEY = 'seat-booking-checkout';

export function saveCheckout(checkout) {
  if (checkout) sessionStorage.setItem(CHECKOUT_KEY, JSON.stringify(checkout));
  else sessionStorage.removeItem(CHECKOUT_KEY);
}

// Call once when the site loads. Returns { result, checkout }.
// result comes from the API's redirect: 'paid', 'failed', ... or null for a normal visit.
export function readPaymentReturn() {
  const result = new URLSearchParams(window.location.search).get('payment');
  if (result) window.history.replaceState(null, '', window.location.pathname);
  let checkout = null;
  try {
    checkout = JSON.parse(sessionStorage.getItem(CHECKOUT_KEY));
  } catch {
    // Unreadable, so treat it as missing.
  }
  if (result && result !== 'failed') {
    saveCheckout(null);
    checkout = null;
  }
  return { result, checkout };
}

// Opens the payment window. If a bank page is needed, the browser leaves this page and comes
// back through the API's callback route. Otherwise it returns Razorpay's answer, or null if the user closed the window.
// onFailed gets a message for each failed try. The window stays open, so the user can try again.
export async function openCheckout({ order, secondsLeft, description, email, name, onFailed }) {
  await loadScript();
  return new Promise((resolve) => {
    const checkout = new window.Razorpay({
      key: order.razorpay_key_id,
      order_id: order.razorpay_order_id,
      amount: order.amount_paise,
      currency: 'INR',
      name: 'Seat Booking',
      description,
      prefill: { name, email },
      timeout: secondsLeft,
      theme: { color: '#1f5fbf' },
      // Popups are often blocked or lost behind other windows, so do not use one.
      redirect: true,
      callback_url: `${window.location.origin}/api/orders/${order.id}/callback`,
      handler: resolve,
      modal: { ondismiss: () => resolve(null) },
    });
    checkout.on('payment.failed', ({ error }) => onFailed(error?.description || 'The payment failed.'));
    checkout.open();
  });
}
