const request = require('supertest');
const app = require('../src/app');
const { pool } = require('../src/db');

const PASSWORD = 'correct-horse';
let counter = 0;

// Registers and logs in through the API. Returns { id, email, token }.
async function newUser(role = 'user') {
  counter += 1;
  const email = `user${counter}@test.com`;
  await request(app).post('/auth/register').send({ name: 'Test', email, password: PASSWORD });
  // The API never makes admins, so tests change the role in the database.
  if (role === 'admin') await pool.query("UPDATE users SET role = 'admin' WHERE email = $1", [email]);
  const res = await request(app).post('/auth/login').send({ email, password: PASSWORD });
  return { id: res.body.user.id, email, token: res.body.token };
}

// Sends a request, with a login token if a user is given.
function call(method, url, user, body) {
  const req = request(app)[method](url);
  if (user) req.set('Authorization', `Bearer ${user.token}`);
  return req.send(body);
}

const eventDetails = (changes) => ({
  title: 'Concert',
  venue: 'Hall',
  starts_at: '2099-01-01T19:00:00Z',
  seat_count: 3,
  price_paise: 0,
  ...changes,
});

// Creates an event through the API and returns its seats.
async function newSeats(admin, seat_count = 3, price_paise = 0) {
  const res = await call('post', '/events', admin, eventDetails({ seat_count, price_paise }));
  const seats = await call('get', `/events/${res.body.event.id}/seats`);
  return seats.body.seats;
}

async function confirmedCount(seatId) {
  const { rows } = await pool.query(
    "SELECT count(*)::int AS n FROM bookings WHERE seat_id = $1 AND status = 'confirmed'",
    [seatId]
  );
  return rows[0].n;
}

async function resetDatabase() {
  await pool.query('TRUNCATE bookings, orders, seats, events, users RESTART IDENTITY');
}

module.exports = { PASSWORD, app, pool, newUser, call, eventDetails, newSeats, confirmedCount, resetDatabase };
