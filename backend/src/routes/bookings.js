const express = require('express');
const { pool, withTransaction } = require('../db');
const { requireLogin } = require('../auth');
const { HttpError, UNIQUE_VIOLATION, FOREIGN_KEY_VIOLATION } = require('../errors');
const { MY_BOOKINGS_SQL } = require('../queries');
const validate = require('../validate');

const router = express.Router();
router.use(requireLogin); // every booking route needs a login

router.post('/', async (req, res) => {
  const seatId = validate.seatId((req.body || {}).seat_id);

  try {
    const booking = await withTransaction(async (client) => {
      // 1. Lock the seat row. Other requests for this seat wait here.
      const seat = await client.query('SELECT id FROM seats WHERE id = $1 FOR UPDATE', [seatId]);
      if (seat.rows.length === 0) throw new HttpError(404, 'Seat not found');

      // 2. We hold the lock, so this answer cannot change before we commit.
      const taken = await client.query(
        "SELECT 1 FROM bookings WHERE seat_id = $1 AND status = 'confirmed'",
        [seatId]
      );
      if (taken.rows.length > 0) throw new HttpError(409, 'This seat is already taken');

      // 3. The seat is free, so book it.
      const { rows } = await client.query(
        `INSERT INTO bookings (user_id, seat_id) VALUES ($1, $2)
         RETURNING id, seat_id, status, created_at`,
        [req.user.id, seatId]
      );
      return rows[0];
    });
    res.status(201).json({ booking });
  } catch (err) {
    // Safety net: the unique index refused a second confirmed booking.
    if (err.code === UNIQUE_VIOLATION) throw new HttpError(409, 'This seat is already taken');
    // The token is valid but its user is gone, for example after a database reset.
    if (err.code === FOREIGN_KEY_VIOLATION) throw new HttpError(401, 'Please log in again');
    throw err;
  }
});

router.get('/me', async (req, res) => {
  const { rows } = await pool.query(MY_BOOKINGS_SQL, [req.user.id]);
  res.json({ bookings: rows });
});

router.delete('/:id', async (req, res) => {
  const id = validate.idParam(req.params.id);

  // One statement checks the owner and cancels, so nothing can change in between.
  const { rows } = await pool.query(
    `UPDATE bookings SET status = 'cancelled'
     WHERE id = $1 AND user_id = $2 AND status = 'confirmed'
     RETURNING id, seat_id, status, created_at`,
    [id, req.user.id]
  );
  if (rows.length > 0) return res.json({ booking: rows[0] });

  // Nothing was cancelled, so find out why and give a clear answer.
  const found = await pool.query('SELECT user_id FROM bookings WHERE id = $1', [id]);
  if (found.rows.length === 0) throw new HttpError(404, 'Booking not found');
  if (found.rows[0].user_id !== req.user.id) {
    throw new HttpError(403, 'You can only cancel your own bookings');
  }
  throw new HttpError(409, 'This booking is already cancelled');
});

module.exports = router;
