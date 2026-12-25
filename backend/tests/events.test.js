const { pool, newUser, call, eventDetails, resetDatabase } = require('./helpers');

let admin;
let user;

beforeAll(async () => {
  await resetDatabase();
  admin = await newUser('admin');
  user = await newUser();
});
afterAll(() => pool.end());

test('an admin creates an event with numbered, free seats', async () => {
  const created = await call('post', '/events', admin, eventDetails({ seat_count: 3, price_paise: 25000 }));
  expect(created.status).toBe(201);
  expect(created.body.event).toMatchObject({ title: 'Concert', venue: 'Hall', seat_count: 3, price_paise: 25000 });

  const res = await call('get', `/events/${created.body.event.id}/seats`);
  expect(res.status).toBe(200);
  expect(res.body.seats.map((s) => [s.seat_number, s.booked])).toEqual([
    [1, false], [2, false], [3, false],
  ]);
});

test('anyone can list events, soonest first', async () => {
  await call('post', '/events', admin, eventDetails({ title: 'Sooner', starts_at: '2098-01-01T19:00:00Z' }));
  const res = await call('get', '/events');
  expect(res.status).toBe(200);
  expect(res.body.events.map((e) => e.title)).toEqual(['Sooner', 'Concert']);
});

test('a normal user cannot create events', async () => {
  expect((await call('post', '/events', user, eventDetails())).status).toBe(403);
});

test('creating events needs a login', async () => {
  expect((await call('post', '/events', null, eventDetails())).status).toBe(401);
});

test.each([
  ['missing title', { title: undefined }],
  ['missing venue', { venue: '' }],
  ['bad date', { starts_at: 'tomorrow' }],
  ['impossible date', { starts_at: '2099-13-45T10:00:00Z' }],
  ['past date', { starts_at: '2001-01-01T10:00:00Z' }],
  ['zero seats', { seat_count: 0 }],
  ['too many seats', { seat_count: 1001 }],
  ['no price', { price_paise: undefined }],
  ['negative price', { price_paise: -100 }],
  ['price below 1 rupee', { price_paise: 99 }],
  ['price too high', { price_paise: 10_000_001 }],
  ['seats as text', { seat_count: '10' }],
])('refuses an event with %s', async (_, changes) => {
  const res = await call('post', '/events', admin, eventDetails(changes));
  expect(res.status).toBe(400);
});

test('an unknown event gives 404 and a bad id gives 400', async () => {
  expect((await call('get', '/events/999999/seats')).status).toBe(404);
  expect((await call('get', '/events/abc/seats')).status).toBe(400);
  expect((await call('get', '/events/99999999999/seats')).status).toBe(400);
});

test('SQL inside the input is stored as plain text', async () => {
  const title = "'); DROP TABLE bookings; --";
  const res = await call('post', '/events', admin, eventDetails({ title }));
  expect(res.body.event.title).toBe(title);
  expect((await call('get', '/bookings/me', user)).status).toBe(200);
});
