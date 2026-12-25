const { pool, call } = require('./helpers');

afterAll(() => pool.end());

test('health check answers when the database is up', async () => {
  const res = await call('get', '/health');
  expect(res.status).toBe(200);
});

test('an unknown address gives 404 as JSON', async () => {
  const res = await call('get', '/nope');
  expect(res.status).toBe(404);
  expect(res.body).toEqual({ error: 'Not found' });
});
