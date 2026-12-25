// Adds an event and its seats, numbered 1 to seats.
// Call it inside a transaction so an event never exists without its seats.
async function createEvent(client, { title, venue, startsAt, seats, pricePaise }) {
  const { rows } = await client.query(
    'INSERT INTO events (title, venue, starts_at, price_paise) VALUES ($1, $2, $3, $4) RETURNING *',
    [title, venue, startsAt, pricePaise]
  );
  const event = rows[0];
  await client.query(
    'INSERT INTO seats (event_id, seat_number) SELECT $1, generate_series(1, $2::int)',
    [event.id, seats]
  );
  return event;
}

module.exports = { createEvent };
