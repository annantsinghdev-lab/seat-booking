const { pool, newUser, call, newSeats, confirmedCount, resetDatabase } = require('./helpers');

let admin;
let asha;
let ben;

beforeAll(async () => {
  await resetDatabase();
  admin = await newUser('admin');
  asha = await newUser();
  ben = await newUser();
});
afterAll(() => pool.end());

const book = (user, seatId) => call('post', '/bookings', user, { seat_id: seatId });
const bookMany = (user, seatIds) => call('post', '/bookings', user, { seat_ids: seatIds });
const cancel = (user, id) => call('delete', `/bookings/${id}`, user);

describe('booking', () => {
  test('a user books a free seat and it shows as booked', async () => {
    const [seat] = await newSeats(admin);
    const res = await book(asha, seat.id);
    expect(res.status).toBe(201);
    expect(res.body.booking).toMatchObject({ seat_id: seat.id, status: 'confirmed' });

    const mine = await call('get', '/bookings/me', asha);
    expect(mine.body.bookings[0]).toMatchObject({
      id: res.body.booking.id, title: 'Concert', seat_number: 1, status: 'confirmed',
    });
  });

  test('a taken seat gives 409', async () => {
    const [seat] = await newSeats(admin);
    await book(asha, seat.id);
    const res = await book(ben, seat.id);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('This seat is already taken');
    expect(await confirmedCount(seat.id)).toBe(1);
  });

  test('booking needs a login, a valid seat id and a real seat', async () => {
    const [seat] = await newSeats(admin);
    expect((await book(null, seat.id)).status).toBe(401);
    expect((await book(asha, 'abc')).status).toBe(400);
    expect((await book(asha, undefined)).status).toBe(400);
    expect((await book(asha, 999999)).status).toBe(404);
  });

  test('a valid token for a deleted user gives 401', async () => {
    const [seat] = await newSeats(admin);
    const gone = await newUser();
    await pool.query('DELETE FROM users WHERE id = $1', [gone.id]);
    expect((await book(gone, seat.id)).status).toBe(401);
  });
});

describe('booking several seats', () => {
  test('a user books several seats in one request', async () => {
    const seats = await newSeats(admin);
    const ids = seats.map((seat) => seat.id);
    const res = await bookMany(asha, ids);
    expect(res.status).toBe(201);
    expect(res.body.bookings.map((b) => b.seat_id).sort((a, b) => a - b)).toEqual(ids);
    for (const id of ids) expect(await confirmedCount(id)).toBe(1);
  });

  test('if one seat is taken, none are booked and the answer names it', async () => {
    const [one, two, three] = await newSeats(admin);
    await book(ben, two.id);
    const res = await bookMany(asha, [one.id, two.id, three.id]);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Already taken: seat 2');
    expect(await confirmedCount(one.id)).toBe(0);
    expect(await confirmedCount(three.id)).toBe(0);
  });

  test('if one seat does not exist, none are booked', async () => {
    const [seat] = await newSeats(admin);
    expect((await bookMany(asha, [seat.id, 999999])).status).toBe(404);
    expect(await confirmedCount(seat.id)).toBe(0);
  });

  test('bad lists give 400', async () => {
    const [seat] = await newSeats(admin);
    for (const bad of [[], 'abc', null, ['1'], [seat.id, seat.id], Array(1001).fill(1)]) {
      expect((await bookMany(asha, bad)).status).toBe(400);
    }
    const both = await call('post', '/bookings', asha, { seat_id: seat.id, seat_ids: [seat.id] });
    expect(both.status).toBe(400);
  });

  test('overlapping requests in opposite orders do not deadlock', async () => {
    for (let round = 0; round < 10; round += 1) {
      const ids = (await newSeats(admin, 20)).map((seat) => seat.id);
      const reversed = [...ids].reverse();
      const results = await Promise.all(
        Array.from({ length: 8 }, (_, i) => bookMany(i % 2 ? asha : ben, i % 2 ? ids : reversed))
      );
      expect(results.map((r) => r.status).sort()).toEqual([201, ...Array(7).fill(409)]);
    }
  });
});

describe('two people at the same moment', () => {
  test('30 users ask for one seat at once: one gets it, 29 get 409', async () => {
    const [seat] = await newSeats(admin);
    const users = await Promise.all(Array.from({ length: 30 }, () => newUser()));
    const results = await Promise.all(users.map((user) => book(user, seat.id)));
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, ...Array(29).fill(409)]);
    expect(await confirmedCount(seat.id)).toBe(1);
  });

  test('the unique index still gives 409 when something skips the row lock', async () => {
    const [seat] = await newSeats(admin);
    // Pretend to be buggy code: insert a booking without locking the seat.
    // "replica" turns off the foreign key check, which would otherwise wait for the lock.
    const other = await pool.connect();
    try {
      await other.query('BEGIN');
      await other.query('SET LOCAL session_replication_role = replica');
      await other.query('INSERT INTO bookings (user_id, seat_id) VALUES ($1, $2)', [ben.id, seat.id]);

      // The API cannot see the uncommitted booking, so its own INSERT waits on the index.
      const pending = book(asha, seat.id).then((res) => res);
      await waitUntilBlocked();
      await other.query('COMMIT');

      expect((await pending).status).toBe(409);
      expect(await confirmedCount(seat.id)).toBe(1);
    } finally {
      other.release();
    }
  });

  // Waits until the API's INSERT is stuck behind the other transaction.
  async function waitUntilBlocked() {
    for (let i = 0; i < 100; i += 1) {
      const { rows } = await pool.query(
        `SELECT 1 FROM pg_stat_activity
         WHERE datname = current_database() AND wait_event_type = 'Lock'
           AND query LIKE 'INSERT INTO bookings%'`
      );
      if (rows.length > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('The booking request never reached the unique index');
  }
});

describe('errors inside the transaction', () => {
  test('a failure rolls back, gives 500 and releases every connection', async () => {
    const [seat] = await newSeats(admin);
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    // Make every INSERT fail inside the database.
    await pool.query("ALTER TABLE bookings ADD CONSTRAINT broken CHECK (status = 'x') NOT VALID");
    try {
      // More failures than the pool has connections (10): a leak would hang here.
      for (let i = 0; i < 12; i += 1) {
        const res = await book(asha, seat.id);
        expect(res.status).toBe(500);
        expect(res.body).toEqual({ error: 'Something went wrong' });
      }
    } finally {
      await pool.query('ALTER TABLE bookings DROP CONSTRAINT broken');
      log.mockRestore();
    }
    expect((await book(asha, seat.id)).status).toBe(201);
  });
});

describe('cancelling', () => {
  test('a user cancels their own booking and the row is kept', async () => {
    const [seat] = await newSeats(admin);
    const { body } = await book(asha, seat.id);
    const res = await cancel(asha, body.booking.id);
    expect(res.status).toBe(200);
    expect(res.body.booking.status).toBe('cancelled');

    const mine = await call('get', '/bookings/me', asha);
    expect(mine.body.bookings.find((b) => b.id === body.booking.id).status).toBe('cancelled');
  });

  test("a user cannot cancel or see another user's booking", async () => {
    const [seat] = await newSeats(admin);
    const { body } = await book(asha, seat.id);
    expect((await cancel(ben, body.booking.id)).status).toBe(403);
    expect(await confirmedCount(seat.id)).toBe(1);

    const bens = await call('get', '/bookings/me', ben);
    expect(bens.body.bookings.map((b) => b.id)).not.toContain(body.booking.id);
  });

  test('cancelling twice gives 409, an unknown booking 404, no login 401', async () => {
    const [seat] = await newSeats(admin);
    const { body } = await book(asha, seat.id);
    await cancel(asha, body.booking.id);
    expect((await cancel(asha, body.booking.id)).status).toBe(409);
    expect((await cancel(asha, 999999)).status).toBe(404);
    expect((await cancel(null, body.booking.id)).status).toBe(401);
  });

  test('a cancelled seat can be booked again by someone else', async () => {
    const [seat] = await newSeats(admin);
    const { body } = await book(asha, seat.id);
    await cancel(asha, body.booking.id);
    expect((await book(ben, seat.id)).status).toBe(201);
    expect(await confirmedCount(seat.id)).toBe(1);
  });
});
