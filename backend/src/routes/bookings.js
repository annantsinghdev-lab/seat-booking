const express = require('express');
const { pool, withTransaction } = require('../db');
const { requireLogin } = require('../auth');
const { HttpError, UNIQUE_VIOLATION, FOREIGN_KEY_VIOLATION } = require('../errors');
const { MY_BOOKINGS_SQL } = require('../queries');
const razorpay = require('../razorpay');
const { lockFreeSeats } = require('../seats');
const validate = require('../validate');

const router = express.Router();
router.use(requireLogin); // every booking route needs a login

// Books every seat in the list, or none of them. Only for free events: see orders.js for paid ones.
async function bookSeats(userId, seatIds) {
  const oneSeat = seatIds.length === 1;
  try {
    return await withTransaction(async (client) => {
      const seats = await lockFreeSeats(client, seatIds);
      // Without this check, anyone could skip the payment by calling this route.
      if (seats.some((seat) => seat.price_paise > 0)) {
        throw new HttpError(402, 'These seats must be paid for');
      }

      // The seats are free, so book them.
      const { rows } = await client.query(
        `INSERT INTO bookings (user_id, seat_id) SELECT $1, unnest($2::int[])
         RETURNING id, seat_id, status, created_at`,
        [userId, seatIds]
      );
      return rows;
    });
  } catch (err) {
    // Safety net: the unique index refused a second confirmed booking.
    if (err.code === UNIQUE_VIOLATION) {
      throw new HttpError(409, oneSeat ? 'This seat is already taken' : 'One of these seats is already taken');
    }
    // The token is valid but its user is gone, for example after a database reset.
    if (err.code === FOREIGN_KEY_VIOLATION) throw new HttpError(401, 'Please log in again');
    throw err;
  }
}

// Takes { seat_ids: [1, 2] } for several seats, or { seat_id: 1 } for one.
router.post('/', async (req, res) => {
  const body = req.body || {};
  if (body.seat_ids !== undefined) {
    if (body.seat_id !== undefined) throw new HttpError(400, 'Send seat_id or seat_ids, not both');
    const bookings = await bookSeats(req.user.id, validate.seatIds(body.seat_ids));
    return res.status(201).json({ bookings });
  }
  const [booking] = await bookSeats(req.user.id, [validate.seatId(body.seat_id)]);
  res.status(201).json({ booking });
});

router.get('/me', async (req, res) => {
  const { rows } = await pool.query(MY_BOOKINGS_SQL, [req.user.id]);
  res.json({ bookings: rows });
});

router.delete('/:id', async (req, res) => {
  const id = validate.idParam(req.params.id);

  const cancelled = await withTransaction(async (client) => {
    // One statement checks the owner and cancels, so nothing can change in between.
    const { rows } = await client.query(
      `UPDATE bookings SET status = 'cancelled'
       WHERE id = $1 AND user_id = $2 AND status = 'confirmed'
       RETURNING id, seat_id, status, created_at, order_id, price_paise`,
      [id, req.user.id]
    );
    const booking = rows[0];
    if (booking?.order_id) {
      // If the refund fails, the error rolls back and the booking stays confirmed.
      const order = await client.query('SELECT razorpay_payment_id FROM orders WHERE id = $1', [booking.order_id]);
      await razorpay.refund(order.rows[0].razorpay_payment_id, booking.price_paise, `booking-${id}`);
    }
    return booking;
  });
  if (cancelled) return res.json({ booking: cancelled });

  // Nothing was cancelled, so find out why and give a clear answer.
  const found = await pool.query('SELECT user_id, status FROM bookings WHERE id = $1', [id]);
  if (found.rows.length === 0) throw new HttpError(404, 'Booking not found');
  if (found.rows[0].user_id !== req.user.id) {
    throw new HttpError(403, 'You can only cancel your own bookings');
  }
  throw new HttpError(409, found.rows[0].status === 'cancelled'
    ? 'This booking is already cancelled'
    : 'This booking is not paid yet');
});

module.exports = router;
