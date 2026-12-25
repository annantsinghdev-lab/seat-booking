// An order is one payment for one or more seats.
//   pending    -> the seats are held while the user pays
//   paid       -> the bookings are confirmed
//   expired    -> not paid, the seats are free again
//   refund_due -> paid too late and a seat was gone, so the money must go back
//   refunded   -> the money was sent back
const { pool, withTransaction } = require('./db');
const { HttpError } = require('./errors');
const razorpay = require('./razorpay');
const { lockFreeSeats } = require('./seats');

const PAY_MINUTES = 10; // how long the payment window stays open
const HOLD_MINUTES = 12; // a little longer, so a last-second payment still counts
const MAX_ORDER_PAISE = 50_000_000; // 5 lakh rupees, Razorpay's usual limit for one payment

async function createOrder(userId, seatIds) {
  razorpay.requireKeys(); // do not hold seats that nobody can pay for

  const order = await withTransaction(async (client) => {
    const seats = await lockFreeSeats(client, seatIds);
    if (seats.some((seat) => seat.event_id !== seats[0].event_id)) {
      throw new HttpError(400, 'All seats must be for the same event');
    }
    // The price always comes from the database, never from the browser.
    const price = seats[0].price_paise;
    const amount = price * seats.length;
    if (amount === 0) throw new HttpError(400, 'This event is free, so there is nothing to pay');
    if (amount > MAX_ORDER_PAISE) throw new HttpError(400, 'This is too much for one payment. Choose fewer seats');

    const { rows } = await client.query(
      `INSERT INTO orders (user_id, amount_paise, expires_at)
       VALUES ($1, $2, now() + make_interval(mins => $3)) RETURNING id, amount_paise`,
      [userId, amount, HOLD_MINUTES]
    );
    await client.query(
      `INSERT INTO bookings (user_id, seat_id, status, order_id, price_paise)
       SELECT $1, unnest($2::int[]), 'pending', $3, $4`,
      [userId, seatIds, rows[0].id, price]
    );
    return rows[0];
  });

  // Outside the transaction, so a slow answer from Razorpay does not keep seats locked.
  try {
    const { id } = await razorpay.createOrder(order.id, order.amount_paise);
    const { rowCount } = await pool.query(
      "UPDATE orders SET razorpay_order_id = $2 WHERE id = $1 AND status = 'pending'",
      [order.id, id]
    );
    if (rowCount === 0) throw new HttpError(409, 'This order was cancelled');
    return { ...order, razorpay_order_id: id, pay_seconds: PAY_MINUTES * 60 };
  } catch (err) {
    await releaseSeats(order.id);
    throw err;
  }
}

// Records a successful payment. Safe to call again for the same order. Returns the new status.
async function settle(orderId, paymentId) {
  const status = await withTransaction(async (client) => {
    const { rows } = await client.query('SELECT status FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    const before = rows[0].status;
    if (before !== 'pending' && before !== 'expired') return before;

    let after = 'paid';
    if (before === 'expired') {
      // The hold ended before the payment arrived. Take the seats back if they are still free.
      const held = await client.query('SELECT seat_id FROM bookings WHERE order_id = $1', [orderId]);
      try {
        await lockFreeSeats(client, held.rows.map((row) => row.seat_id));
      } catch (err) {
        if (err.status !== 409) throw err;
        after = 'refund_due';
      }
    }
    if (after === 'paid') {
      await client.query("UPDATE bookings SET status = 'confirmed' WHERE order_id = $1 AND status = $2", [orderId, before]);
    }
    await client.query(
      'UPDATE orders SET status = $2, razorpay_payment_id = $3 WHERE id = $1',
      [orderId, after, paymentId]
    );
    return after;
  });

  if (status !== 'refund_due') return status;
  try {
    await refundOrder(orderId);
    return 'refunded';
  } catch {
    return status; // cleanUp tries again
  }
}

async function refundOrder(orderId) {
  const { rows } = await pool.query('SELECT amount_paise, razorpay_payment_id FROM orders WHERE id = $1', [orderId]);
  await razorpay.refund(rows[0].razorpay_payment_id, rows[0].amount_paise, `order-${orderId}`);
  await pool.query("UPDATE orders SET status = 'refunded' WHERE id = $1", [orderId]);
}

function releaseSeats(orderId) {
  return withTransaction(async (client) => {
    const { rowCount } = await client.query(
      "UPDATE orders SET status = 'expired' WHERE id = $1 AND status = 'pending'",
      [orderId]
    );
    if (rowCount > 0) {
      await client.query("UPDATE bookings SET status = 'expired' WHERE order_id = $1 AND status = 'pending'", [orderId]);
    }
  });
}

// Ends a pending order. Asks Razorpay first, because the user may have paid
// and then lost the connection or closed the browser.
async function closeOrder(order) {
  if (order.razorpay_order_id) {
    const paymentId = await razorpay.findPayment(order.razorpay_order_id);
    if (paymentId) return settle(order.id, paymentId);
  }
  await releaseSeats(order.id);
  const { rows } = await pool.query('SELECT status FROM orders WHERE id = $1', [order.id]);
  return rows[0].status;
}

// Runs every 30 seconds: finishes orders whose time is up and refunds that failed.
async function cleanUp() {
  const { rows } = await pool.query(
    `SELECT id, status, razorpay_order_id FROM orders
     WHERE (status = 'pending' AND expires_at < now()) OR status = 'refund_due'
     ORDER BY id`
  );
  for (const order of rows) {
    try {
      if (order.status === 'refund_due') await refundOrder(order.id);
      else await closeOrder(order);
    } catch (err) {
      console.error(`Could not finish order ${order.id}, will try again:`, err.message);
    }
  }
}

module.exports = { createOrder, settle, closeOrder, cleanUp };
