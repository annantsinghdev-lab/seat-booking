// A. 100 different users ask for the same seat at the same moment. Repeated for 20 seats.
const { Client } = require('../backend/node_modules/pg');
const { save, call, adminLogin, newEvent, newUsers } = require('./common');

const USERS = 100;
const SEATS = 20;

async function main() {
  const tokens = await newUsers(USERS);
  const event = await newEvent(await adminLogin(), 'Double booking benchmark', SEATS);
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();

  const seats = [];
  for (const seat of event.seats) {
    // Start all requests together and wait for every answer.
    const statuses = await Promise.all(tokens.map((token) =>
      call('POST', '/bookings', token, { seat_id: seat.id }).then(
        (res) => res.status,
        (err) => `network error: ${err.message}`
      )));

    // Ask the database directly, not the API, how many bookings exist.
    const { rows } = await db.query(
      "SELECT count(*)::int AS n FROM bookings WHERE seat_id = $1 AND status = 'confirmed'",
      [seat.id]
    );
    const successes = statuses.filter((s) => s === 201).length;
    const conflicts = statuses.filter((s) => s === 409).length;
    seats.push({
      seat_id: seat.id,
      requests: statuses.length,
      successes,
      conflicts_409: conflicts,
      other_errors: statuses.length - successes - conflicts,
      confirmed_in_database: rows[0].n,
      statuses,
    });
  }
  await db.end();

  const sum = (key) => seats.reduce((total, seat) => total + seat[key], 0);
  const totals = {
    seats: seats.length,
    requests: sum('requests'),
    successes: sum('successes'),
    conflicts_409: sum('conflicts_409'),
    other_errors: sum('other_errors'),
    fewest_confirmed_on_a_seat: Math.min(...seats.map((s) => s.confirmed_in_database)),
    most_confirmed_on_a_seat: Math.max(...seats.map((s) => s.confirmed_in_database)),
  };
  save('a-double-booking.json', { recorded_at: new Date().toISOString(), totals, seats });
  console.log(totals);
}

main();
