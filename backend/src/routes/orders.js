const express = require('express');
const { pool } = require('../db');
const { requireLogin } = require('../auth');
const { razorpayKeyId } = require('../config');
const { HttpError, UNIQUE_VIOLATION, FOREIGN_KEY_VIOLATION } = require('../errors');
const orders = require('../orders');
const razorpay = require('../razorpay');
const validate = require('../validate');

const router = express.Router();

// After the bank page, Razorpay sends the browser here with a form POST, so there is no
// login token. The signature proves that the payment is real. Answers with a redirect to the site.
router.post('/:id/callback', express.urlencoded({ extended: false, limit: '10kb' }), async (req, res) => {
  const id = validate.idParam(req.params.id);
  const { razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
  const { rows } = await pool.query('SELECT razorpay_order_id FROM orders WHERE id = $1', [id]);
  const razorpayOrderId = rows[0]?.razorpay_order_id;

  let result = 'failed';
  if (razorpayOrderId && typeof paymentId === 'string' && typeof signature === 'string'
    && razorpay.isValidSignature(razorpayOrderId, paymentId, signature)) {
    try {
      result = await orders.settle(id, paymentId);
    } catch (err) {
      // The money was taken. The clean-up asks Razorpay later and confirms the booking.
      console.error(`Could not settle order ${id}:`, err);
      result = 'checking';
    }
  }
  res.redirect(303, `/?payment=${result}`);
});

router.use(requireLogin);

async function findOwnOrder(req) {
  const { rows } = await pool.query(
    'SELECT id, status, razorpay_order_id FROM orders WHERE id = $1 AND user_id = $2',
    [validate.idParam(req.params.id), req.user.id]
  );
  if (rows.length === 0) throw new HttpError(404, 'Order not found');
  return rows[0];
}

// Holds the seats and starts a payment.
router.post('/', async (req, res) => {
  const seatIds = validate.seatIds((req.body || {}).seat_ids);
  try {
    const order = await orders.createOrder(req.user.id, seatIds);
    res.status(201).json({ order: { ...order, razorpay_key_id: razorpayKeyId } });
  } catch (err) {
    if (err.code === UNIQUE_VIOLATION) throw new HttpError(409, 'One of these seats is already taken');
    if (err.code === FOREIGN_KEY_VIOLATION) throw new HttpError(401, 'Please log in again');
    throw err;
  }
});

// The browser calls this after paying. The signature proves that the payment is real.
router.post('/:id/verify', async (req, res) => {
  const body = req.body || {};
  const paymentId = validate.text(body.razorpay_payment_id, 'razorpay_payment_id', 100);
  const signature = validate.text(body.razorpay_signature, 'razorpay_signature', 200);
  const order = await findOwnOrder(req);
  if (!order.razorpay_order_id || !razorpay.isValidSignature(order.razorpay_order_id, paymentId, signature)) {
    throw new HttpError(400, 'This payment could not be verified');
  }
  res.json({ status: await orders.settle(order.id, paymentId) });
});

// Gives the seats back, unless the order turns out to be paid.
router.delete('/:id', async (req, res) => {
  const order = await findOwnOrder(req);
  res.json({ status: order.status === 'pending' ? await orders.closeOrder(order) : order.status });
});

module.exports = router;
