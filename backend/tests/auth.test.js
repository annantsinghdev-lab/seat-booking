const jwt = require('jsonwebtoken');
const { PASSWORD, pool, newUser, call, resetDatabase } = require('./helpers');

beforeAll(resetDatabase);
afterAll(() => pool.end());

const person = (changes) => ({ name: 'Asha', email: 'asha@test.com', password: PASSWORD, ...changes });

describe('register', () => {
  test('creates a user and never returns the password hash', async () => {
    const res = await call('post', '/auth/register', null, person());
    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({
      id: expect.any(Number), name: 'Asha', email: 'asha@test.com', role: 'user',
    });
  });

  test('stores a bcrypt hash, not the password', async () => {
    const { rows } = await pool.query("SELECT password_hash FROM users WHERE email = 'asha@test.com'");
    expect(rows[0].password_hash).toMatch(/^\$2b\$10\$/);
  });

  test('ignores a role sent by the caller', async () => {
    const res = await call('post', '/auth/register', null, person({ email: 'sly@test.com', role: 'admin' }));
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('user');
  });

  test('refuses an email that is already registered, in any letter case', async () => {
    const res = await call('post', '/auth/register', null, person({ email: 'ASHA@test.com' }));
    expect(res.status).toBe(409);
  });

  test.each([
    ['missing name', { name: undefined }],
    ['blank name', { name: '   ' }],
    ['name that is not text', { name: { a: 1 } }],
    ['name with a null character', { name: 'a\0b' }],
    ['very long name', { name: 'a'.repeat(101) }],
    ['bad email', { email: 'not-an-email' }],
    ['short password', { password: 'short' }],
    ['password over 72 bytes', { password: 'a'.repeat(73) }],
  ])('refuses %s', async (_, changes) => {
    const res = await call('post', '/auth/register', null, person({ email: 'new@test.com', ...changes }));
    expect(res.status).toBe(400);
    expect(res.body.error).toEqual(expect.any(String));
  });

  test('refuses an empty body and broken JSON', async () => {
    expect((await call('post', '/auth/register')).status).toBe(400);
    const res = await call('post', '/auth/register').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
  });
});

describe('login', () => {
  test('returns a token and the user without the password hash', async () => {
    const res = await call('post', '/auth/login', null, { email: 'asha@test.com', password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(Object.keys(res.body.user).sort()).toEqual(['email', 'id', 'name', 'role']);
  });

  test('gives the same answer for a wrong password and an unknown email', async () => {
    const wrong = await call('post', '/auth/login', null, { email: 'asha@test.com', password: 'wrong-password' });
    const unknown = await call('post', '/auth/login', null, { email: 'nobody@test.com', password: PASSWORD });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  test('refuses a missing password', async () => {
    const res = await call('post', '/auth/login', null, { email: 'asha@test.com' });
    expect(res.status).toBe(400);
  });
});

describe('tokens', () => {
  test('refuses a missing, forged or expired token', async () => {
    const user = await newUser();
    const forged = jwt.sign({ role: 'admin' }, 'wrong-secret', { subject: String(user.id) });
    const expired = jwt.sign({ role: 'user' }, process.env.JWT_SECRET, {
      subject: String(user.id), expiresIn: -10,
    });
    expect((await call('get', '/bookings/me')).status).toBe(401);
    expect((await call('get', '/bookings/me', { token: forged })).status).toBe(401);
    expect((await call('get', '/bookings/me', { token: expired })).status).toBe(401);
    expect((await call('get', '/bookings/me', user)).status).toBe(200);
  });
});
