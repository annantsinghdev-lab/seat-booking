const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const request = require('supertest');
const { pool } = require('../src/db');
const { createSite } = require('../src/site');

let webDir;
let site;

beforeAll(() => {
  webDir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
  fs.mkdirSync(path.join(webDir, 'assets'));
  fs.writeFileSync(path.join(webDir, 'index.html'), '<h1>Seat Booking</h1>');
  fs.writeFileSync(path.join(webDir, 'assets', 'app-123.js'), 'let a;');
  site = createSite(webDir);
});

afterAll(async () => {
  fs.rmSync(webDir, { recursive: true });
  await pool.end();
});

test.each(['/', '/?payment=paid', '/some/page'])('%s gives index.html, never cached', async (url) => {
  const res = await request(site).get(url).expect(200);
  expect(res.text).toContain('Seat Booking');
  expect(res.headers['cache-control']).toBe('no-cache');
});

test('assets are cached, and a missing one is a 404', async () => {
  const res = await request(site).get('/assets/app-123.js').expect(200);
  expect(res.headers['cache-control']).toContain('immutable');
  await request(site).get('/assets/old.js').expect(404);
});

test('the API is under /api', async () => {
  await request(site).get('/api/health').expect(200, { status: 'ok' });
  const res = await request(site).get('/api/nope').expect(404);
  expect(res.body.error).toBeDefined();
});
