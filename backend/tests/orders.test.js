const crypto = require('node:crypto');
const request = require('supertest');
const { app, pool, newUser, call, newSeats, confirmedCount, resetDatabase } = require('./helpers');
const { cleanUp } = require('../src/orders');

// A stand-in for Razorpay: only fetch is replaced, so our own client code still runs.
let requests;
let payments; // what Razorpay says about payments for any order
let failing; // a path that answers with an error
let nextOrder = 0;

let admin;
let asha;
let ben;

beforeAll(async () => {
  await resetDatabase();
  admin = await newUser('admin');
  asha = await newUser();
  ben = await newUser();
});
beforeEach(() => {
  requests = [];
  payments = [];
  failing = null;
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(global, 'fetch').mockImplementation(async (url, options) => {
    const body = options.body && JSON.parse(options.body);
    requests.push({ method: options.method, url, headers: options.headers, body });
    if (failing && url.includes(failing)) return Response.json({ error: { description: 'no' } }, { status: 400 });
    if (url.endsWith('/v1/orders')) return Response.json({ id: `order_${(nextOrder += 1)}` });
    if (url.endsWith('/payments')) return Response.json({ items: payments });
    if (url.endsWith('/refund')) return Response.json({ id: 'rfnd_1' });
    throw new Error(`Unexpected request: ${url}`);
  });
});
afterEach(() => jest.restoreAllMocks());
afterAll(() => pool.end());

const ids = (seats) => seats.map((seat) => seat.id);
const order = (user, seatIds) => call('post', '/orders', user, { seat_ids: seatIds });
const sign = (orderId, paymentId) =>
  crypto.createHmac('sha256', 'fake-secret').update(`${orderId}|${paymentId}`).digest('hex');
const pay = (user, { id, razorpay_order_id: rzp }, paymentId = `pay_${id}`) =>
  call('post', `/orders/${id}/verify`, user, {
    razorpay_payment_id: paymentId, razorpay_signature: sign(rzp, paymentId),
  });
const refunds = () => requests.filter((r) => r.url.endsWith('/refund'));
const endHold = (id) => pool.query("UPDATE orders SET expires_at = now() - interval '1 minute' WHERE id = $1", [id]);
const statusOf = async (id) => (await pool.query('SELECT status FROM orders WHERE id = $1', [id])).rows[0].status;

async function newOrder(user = asha, count = 2) {
  const seats = await newSeats(admin, count, 25000);
  const res = await order(user, ids(seats));
  expect(res.status).toBe(201);
  return { seats, order: res.body.order };
}

test('an order holds the seats and asks Razorpay for the price in the database', async () => {
  const { seats, order: created } = await newOrder();
  expect(created).toMatchObject({ amount_paise: 50000, razorpay_key_id: 'rzp_test_fake', pay_seconds: 600 });
  expect(requests[0].body).toMatchObject({ amount: 50000, currency: 'INR', payment: { capture: 'automatic' } });
  expect(requests[0].headers.Authorization).toBe(`Basic ${btoa('rzp_test_fake:fake-secret')}`);

  expect((await order(ben, [seats[0].id])).status).toBe(409);
  const grid = await call('get', `/events/${(await pool.query('SELECT event_id FROM seats WHERE id = $1', [seats[0].id])).rows[0].event_id}/seats`);
  expect(grid.body.seats.every((seat) => seat.booked)).toBe(true);
});

test('a verified payment confirms every seat, and repeating it changes nothing', async () => {
  const { seats, order: created } = await newOrder();
  for (let i = 0; i < 2; i += 1) {
    const res = await pay(asha, created);
    expect(res.body).toEqual({ status: 'paid' });
  }
  for (const id of ids(seats)) expect(await confirmedCount(id)).toBe(1);
  expect(refunds()).toHaveLength(0);
});

test('a fake signature confirms nothing', async () => {
  const { seats, order: created } = await newOrder();
  for (const signature of ['x', 'a'.repeat(64), sign('order_other', 'pay_1')]) {
    const res = await call('post', `/orders/${created.id}/verify`, asha, {
      razorpay_payment_id: 'pay_1', razorpay_signature: signature,
    });
    expect(res.status).toBe(400);
  }
  expect(await confirmedCount(seats[0].id)).toBe(0);
});

describe('returning from the bank page', () => {
  const callback = (id, body) => request(app).post(`/orders/${id}/callback`).type('form').send(body);

  test('a real payment is confirmed without a login token', async () => {
    const { seats, order: created } = await newOrder();
    const res = await callback(created.id, {
      razorpay_payment_id: 'pay_cb', razorpay_signature: sign(created.razorpay_order_id, 'pay_cb'),
    });
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/?payment=paid');
    expect(await confirmedCount(seats[0].id)).toBe(1);
  });

  test('a failed, fake or unknown payment confirms nothing', async () => {
    const { seats, order: created } = await newOrder();
    const real = sign(created.razorpay_order_id, 'pay_cb2');
    for (const [id, body] of [
      [created.id, { 'error[code]': 'BAD_REQUEST_ERROR' }],
      [created.id, { razorpay_payment_id: 'pay_cb2', razorpay_signature: 'a'.repeat(64) }],
      [created.id, { razorpay_payment_id: ['pay_cb2', 'x'], razorpay_signature: real }],
      [999999, { razorpay_payment_id: 'pay_cb2', razorpay_signature: real }],
    ]) {
      expect((await callback(id, body)).headers.location).toBe('/?payment=failed');
    }
    expect(await confirmedCount(seats[0].id)).toBe(0);
    expect(await statusOf(created.id)).toBe('pending');
  });
});

test('paid seats cannot be booked through the free route', async () => {
  const [seat] = await newSeats(admin, 1, 25000);
  expect((await call('post', '/bookings', asha, { seat_id: seat.id })).status).toBe(402);
  expect((await call('post', '/bookings', asha, { seat_ids: [seat.id] })).status).toBe(402);
});

test('bad orders are refused', async () => {
  const [paid] = await newSeats(admin, 1, 25000);
  const [otherEvent] = await newSeats(admin, 1, 25000);
  const [free] = await newSeats(admin, 1, 0);
  const expensive = await newSeats(admin, 6, 10_000_000);
  expect((await order(null, [paid.id])).status).toBe(401);
  expect((await order(asha, [])).status).toBe(400);
  expect((await order(asha, [free.id])).status).toBe(400);
  expect((await order(asha, [paid.id, otherEvent.id])).status).toBe(400);
  expect((await order(asha, ids(expensive))).status).toBe(400);
  expect(requests).toHaveLength(0);
});

test("a user cannot verify or cancel another user's order", async () => {
  const { order: created } = await newOrder();
  expect((await pay(ben, created)).status).toBe(404);
  expect((await call('delete', `/orders/${created.id}`, ben)).status).toBe(404);
});

test('if Razorpay refuses the order, the seats are free again', async () => {
  const seats = await newSeats(admin, 2, 25000);
  failing = '/v1/orders';
  expect((await order(asha, ids(seats))).status).toBe(502);
  failing = null;
  expect((await order(ben, ids(seats))).status).toBe(201);
});

test('two overlapping orders at once: only one gets the seats', async () => {
  const seats = ids(await newSeats(admin, 5, 25000));
  const results = await Promise.all([order(asha, seats), order(ben, [...seats].reverse())]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
});

test('giving up an order frees the seats and hides it from my bookings', async () => {
  const { seats, order: created } = await newOrder();
  const mine = async () => (await call('get', '/bookings/me', asha)).body.bookings.filter((b) => b.order_id === created.id);
  expect((await mine()).map((b) => b.status)).toEqual(['pending', 'pending']);
  expect((await call('delete', `/orders/${created.id}`, asha)).body).toEqual({ status: 'expired' });
  expect(await mine()).toEqual([]);
  expect((await order(ben, ids(seats))).status).toBe(201);
});

test('giving up an order that was already paid confirms it instead', async () => {
  const { seats, order: created } = await newOrder();
  payments = [{ id: 'pay_failed', status: 'failed' }, { id: 'pay_lost', status: 'captured' }];
  expect((await call('delete', `/orders/${created.id}`, asha)).body).toEqual({ status: 'paid' });
  expect(await confirmedCount(seats[0].id)).toBe(1);
});

describe('clean-up when the time is up', () => {
  test('an unpaid order expires, one with time left stays', async () => {
    const old = await newOrder();
    const fresh = await newOrder();
    await endHold(old.order.id);
    await cleanUp();
    expect(await statusOf(old.order.id)).toBe('expired');
    expect(await statusOf(fresh.order.id)).toBe('pending');
  });

  test('an order paid just before the browser closed is confirmed', async () => {
    const { seats, order: created } = await newOrder();
    await endHold(created.id);
    payments = [{ id: 'pay_closed_tab', status: 'captured' }];
    await cleanUp();
    expect(await statusOf(created.id)).toBe('paid');
    expect(await confirmedCount(seats[1].id)).toBe(1);
  });

  test('if Razorpay cannot be asked, the seats stay held', async () => {
    const { order: created } = await newOrder();
    await endHold(created.id);
    failing = '/payments';
    await cleanUp();
    expect(await statusOf(created.id)).toBe('pending');
    failing = null;
    await cleanUp();
    expect(await statusOf(created.id)).toBe('expired');
  });
});

describe('a payment that arrives after the hold ended', () => {
  test('still gets the seats if they are free', async () => {
    const { seats, order: created } = await newOrder();
    await call('delete', `/orders/${created.id}`, asha);
    expect((await pay(asha, created)).body).toEqual({ status: 'paid' });
    expect(await confirmedCount(seats[0].id)).toBe(1);
  });

  test('is refunded in full if a seat is gone, and a failed refund is retried', async () => {
    const { seats, order: created } = await newOrder();
    await call('delete', `/orders/${created.id}`, asha);
    await order(ben, [seats[0].id]);

    failing = '/refund';
    expect((await pay(asha, created)).body).toEqual({ status: 'refund_due' });
    failing = null;
    await cleanUp();
    expect(await statusOf(created.id)).toBe('refunded');
    expect(refunds()).toHaveLength(2);
    expect(refunds()[1].body).toEqual({ amount: 50000 });
    expect(refunds()[0].headers['X-Refund-Idempotency']).toBe(refunds()[1].headers['X-Refund-Idempotency']);
    expect(await confirmedCount(seats[1].id)).toBe(0);
  });
});

describe('cancelling a paid booking', () => {
  test('refunds the price of that one seat', async () => {
    const { seats, order: created } = await newOrder();
    await pay(asha, created);
    const mine = await call('get', '/bookings/me', asha);
    const booking = mine.body.bookings.find((b) => b.order_id === created.id && b.seat_number === 1);
    expect((await call('delete', `/bookings/${booking.id}`, asha)).status).toBe(200);
    expect(refunds()).toHaveLength(1);
    expect(refunds()[0]).toMatchObject({ body: { amount: 25000 } });
    expect(refunds()[0].url).toContain(`/payments/pay_${created.id}/refund`);
    expect(await confirmedCount(seats[0].id)).toBe(0);
    expect(await confirmedCount(seats[1].id)).toBe(1);
  });

  test('keeps the booking if the refund fails', async () => {
    const { seats, order: created } = await newOrder(asha, 1);
    await pay(asha, created);
    const { rows } = await pool.query('SELECT id FROM bookings WHERE order_id = $1', [created.id]);
    failing = '/refund';
    expect((await call('delete', `/bookings/${rows[0].id}`, asha)).status).toBe(502);
    expect(await confirmedCount(seats[0].id)).toBe(1);
  });

  test('a held seat cannot be cancelled as a booking', async () => {
    const { order: created } = await newOrder(asha, 1);
    const { rows } = await pool.query('SELECT id FROM bookings WHERE order_id = $1', [created.id]);
    expect((await call('delete', `/bookings/${rows[0].id}`, asha)).status).toBe(409);
  });
});
