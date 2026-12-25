// All calls to Razorpay go through this file. With rzp_test_ keys no real money moves.
const crypto = require('node:crypto');
const { razorpayKeyId, razorpayKeySecret } = require('./config');
const { HttpError } = require('./errors');

const API = 'https://api.razorpay.com/v1';

function requireKeys() {
  if (!razorpayKeyId || !razorpayKeySecret) {
    throw new HttpError(503, 'Payments are not set up yet');
  }
}

async function call(method, path, body, extraHeaders) {
  requireKeys();
  let res;
  let data;
  try {
    res = await fetch(API + path, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${razorpayKeyId}:${razorpayKeySecret}`).toString('base64')}`,
        'Content-Type': 'application/json',
        ...extraHeaders,
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    data = await res.json();
  } catch (err) {
    console.error(`Razorpay ${method} ${path} failed:`, err.message);
    throw new HttpError(502, 'Could not reach the payment service. Please try again');
  }
  if (!res.ok) {
    console.error(`Razorpay ${method} ${path} answered ${res.status}:`, data.error?.description);
    throw new HttpError(502, 'The payment service refused the request. Please try again');
  }
  return data;
}

function createOrder(orderId, amountPaise) {
  return call('POST', '/orders', {
    amount: amountPaise,
    currency: 'INR',
    receipt: `order-${orderId}`,
    // Take the money as soon as the bank approves it. 12 minutes is the smallest value allowed.
    payment: {
      capture: 'automatic',
      capture_options: { automatic_expiry_period: 12, manual_expiry_period: 7200, refund_speed: 'normal' },
    },
  });
}

// Returns the id of the successful payment for an order, or null.
async function findPayment(razorpayOrderId) {
  const { items } = await call('GET', `/orders/${razorpayOrderId}/payments`);
  const paid = items.find((p) => p.status === 'captured') || items.find((p) => p.status === 'authorized');
  return paid ? paid.id : null;
}

// The same key always means the same refund, so a retry never pays back twice.
function refund(paymentId, amountPaise, key) {
  return call('POST', `/payments/${paymentId}/refund`, { amount: amountPaise }, {
    'X-Refund-Idempotency': `${paymentId}-${key}`,
  });
}

// Only Razorpay and this server know the secret, so a browser cannot fake a payment.
function isValidSignature(razorpayOrderId, paymentId, signature) {
  requireKeys();
  const expected = crypto.createHmac('sha256', razorpayKeySecret)
    .update(`${razorpayOrderId}|${paymentId}`)
    .digest('hex');
  const given = Buffer.from(signature);
  return given.length === expected.length && crypto.timingSafeEqual(given, Buffer.from(expected));
}

module.exports = { requireKeys, createOrder, findPayment, refund, isValidSignature };
