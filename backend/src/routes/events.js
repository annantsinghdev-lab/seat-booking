const express = require('express');
const { pool, withTransaction } = require('../db');
const { requireLogin, requireAdmin } = require('../auth');
const { createEvent } = require('../events');
const { HttpError } = require('../errors');
const validate = require('../validate');

const router = express.Router();

router.get('/', async (req, res) => {
  const { rows } = await pool.query(
    'SELECT id, title, venue, starts_at, price_paise FROM events ORDER BY starts_at, id'
  );
  res.json({ events: rows });
});

router.get('/:id/seats', async (req, res) => {
  const eventId = validate.idParam(req.params.id);
  const { rows } = await pool.query(
    `SELECT s.id, s.seat_number, b.id IS NOT NULL AS booked
     FROM seats s
     LEFT JOIN bookings b ON b.seat_id = s.id AND b.status IN ('pending', 'confirmed')
     WHERE s.event_id = $1
     ORDER BY s.seat_number`,
    [eventId]
  );
  // Every event is created with at least one seat, so no rows means no event.
  if (rows.length === 0) throw new HttpError(404, 'Event not found');
  res.json({ seats: rows });
});

router.post('/', requireLogin, requireAdmin, async (req, res) => {
  const body = req.body || {};
  const details = {
    title: validate.text(body.title, 'Title', 200),
    venue: validate.text(body.venue, 'Venue', 200),
    startsAt: validate.futureDate(body.starts_at),
    seats: validate.seatCount(body.seat_count),
    pricePaise: validate.pricePaise(body.price_paise),
  };
  const event = await withTransaction((client) => createEvent(client, details));
  res.status(201).json({ event: { ...event, seat_count: details.seats } });
});

module.exports = router;
