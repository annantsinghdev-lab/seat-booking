// Kept in its own file so the index benchmark measures the exact query the app runs.
const MY_BOOKINGS_SQL = `
  SELECT b.id, b.status, b.created_at, s.seat_number, e.title, e.venue, e.starts_at
  FROM bookings b
  JOIN seats s ON s.id = b.seat_id
  JOIN events e ON e.id = s.event_id
  WHERE b.user_id = $1
  ORDER BY b.created_at DESC, b.id DESC`;

module.exports = { MY_BOOKINGS_SQL };
