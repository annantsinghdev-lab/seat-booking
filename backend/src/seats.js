const { HttpError } = require('./errors');

// Locks the seats and checks that all of them are free. Call it inside a transaction.
async function lockFreeSeats(client, seatIds) {
  // 1. Lock the seat rows. Other requests for any of these seats wait here.
  // Everyone locks in id order, so two overlapping requests cannot deadlock.
  const { rows: seats } = await client.query(
    `SELECT s.id, s.event_id, e.price_paise
     FROM seats s JOIN events e ON e.id = s.event_id
     WHERE s.id = ANY($1::int[]) ORDER BY s.id FOR UPDATE OF s`,
    [seatIds]
  );
  if (seats.length !== seatIds.length) throw new HttpError(404, 'Seat not found');

  // 2. We hold the locks, so this answer cannot change before we commit.
  // A pending booking is a seat held for someone who is paying.
  const taken = await client.query(
    `SELECT s.seat_number FROM bookings b JOIN seats s ON s.id = b.seat_id
     WHERE b.seat_id = ANY($1::int[]) AND b.status IN ('pending', 'confirmed')
     ORDER BY s.seat_number`,
    [seatIds]
  );
  if (taken.rows.length > 0) {
    const numbers = taken.rows.map((row) => row.seat_number).join(', ');
    throw new HttpError(409, seatIds.length === 1 ? 'This seat is already taken' : `Already taken: seat ${numbers}`);
  }
  return seats;
}

module.exports = { lockFreeSeats };
