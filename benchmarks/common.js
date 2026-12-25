// Helpers shared by the benchmark scripts.
const fs = require('node:fs');
const path = require('node:path');

const RESULTS = path.join(__dirname, 'results');
const API = `http://127.0.0.1:${process.env.API_PORT || 3100}`;

function save(file, data) {
  const content = typeof data === 'string' ? data : `${JSON.stringify(data, null, 2)}\n`;
  fs.mkdirSync(RESULTS, { recursive: true });
  fs.writeFileSync(path.join(RESULTS, file), content);
  console.log(`Saved benchmarks/results/${file}`);
}

const read = (file) => fs.readFileSync(path.join(RESULTS, file), 'utf8');

// Sends one API request and returns { status, body }.
async function call(method, url, token, body) {
  const res = await fetch(API + url, {
    method,
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

// Like call, but stops the benchmark if the answer is not the expected one.
async function must(status, ...args) {
  const res = await call(...args);
  if (res.status !== status) {
    throw new Error(`${args[0]} ${args[1]} gave ${res.status}: ${JSON.stringify(res.body)}`);
  }
  return res.body;
}

async function login(email, password) {
  return (await must(200, 'POST', '/auth/login', null, { email, password })).token;
}

const adminLogin = () => login(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);

// Creates an event and returns { id, seats }.
async function newEvent(adminToken, title, seatCount) {
  const { event } = await must(201, 'POST', '/events', adminToken, {
    title, venue: 'Benchmark', starts_at: '2099-01-01T10:00:00Z', seat_count: seatCount, price_paise: 0,
  });
  const { seats } = await must(200, 'GET', `/events/${event.id}/seats`);
  return { id: event.id, seats };
}

// Registers and logs in new users. Returns their tokens.
async function newUsers(count) {
  const run = Date.now();
  return Promise.all(Array.from({ length: count }, async (_, i) => {
    const email = `bench-${run}-${i}@example.com`;
    await must(201, 'POST', '/auth/register', null, { name: `Bench ${i}`, email, password: 'bench-password' });
    return login(email, 'bench-password');
  }));
}

function median(numbers) {
  const sorted = [...numbers].sort((a, b) => a - b);
  const middle = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(middle)] : (sorted[middle - 1] + sorted[middle]) / 2;
}

module.exports = { save, read, call, must, adminLogin, newEvent, newUsers, median };
