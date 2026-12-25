// C. Speed of the "my bookings" query without and with an index on bookings(user_id).
// Uses its own database, which is created again on every run.
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('../backend/node_modules/pg');
const { MY_BOOKINGS_SQL } = require('../backend/src/queries');
const { save, median } = require('./common');

const DATABASE = 'booking_index_bench';
const USER_ID = 500;
const RUNS = 10;

const SEED_SQL = `
  INSERT INTO users (name, email, password_hash)
    SELECT 'User ' || n, 'user' || n || '@example.com', 'not-a-real-hash'
    FROM generate_series(1, 1000) n;
  INSERT INTO events (title, venue, starts_at)
    SELECT 'Event ' || n, 'Venue', now() + n * interval '1 day' FROM generate_series(1, 10) n;
  INSERT INTO seats (event_id, seat_number)
    SELECT e, n FROM generate_series(1, 10) e, generate_series(1, 500) n;
  -- 100,000 bookings spread over 1,000 users and 5,000 seats.
  -- Only the first 4,000 are confirmed, each on a different seat.
  INSERT INTO bookings (user_id, seat_id, status, created_at)
    SELECT n * 7919 % 1000 + 1, n % 5000 + 1,
           CASE WHEN n <= 4000 THEN 'confirmed' ELSE 'cancelled' END,
           now() - n * interval '1 minute'
    FROM generate_series(1, 100000) n;
`;

async function connect(database) {
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = `/${database}`;
  const client = new Client({ connectionString: url.href });
  await client.connect();
  return client;
}

async function explain(db) {
  const { rows } = await db.query(`EXPLAIN ANALYZE ${MY_BOOKINGS_SQL}`, [USER_ID]);
  const plan = rows.map((row) => row['QUERY PLAN']).join('\n');
  return { plan, ms: Number(plan.match(/Execution Time: ([\d.]+) ms/)[1]) };
}

async function measure(db, label) {
  await db.query('VACUUM ANALYZE');
  const warmUp = await explain(db);
  const runs = [];
  for (let i = 0; i < RUNS; i += 1) runs.push(await explain(db));
  return {
    label,
    warm_up_ms: warmUp.ms,
    runs_ms: runs.map((run) => run.ms),
    median_ms: median(runs.map((run) => run.ms)),
    plans: runs.map((run) => run.plan),
  };
}

async function main() {
  const server = await connect('postgres');
  await server.query(`DROP DATABASE IF EXISTS ${DATABASE}`);
  await server.query(`CREATE DATABASE ${DATABASE}`);
  await server.end();

  const db = await connect(DATABASE);
  await db.query(fs.readFileSync(path.join(__dirname, '../backend/db/schema.sql'), 'utf8'));
  await db.query(SEED_SQL);
  const { rows: counts } = await db.query('SELECT status, count(*)::int FROM bookings GROUP BY status ORDER BY status');

  await db.query('DROP INDEX bookings_user_id_idx');
  const without = await measure(db, 'without index');
  await db.query('CREATE INDEX bookings_user_id_idx ON bookings (user_id)');
  const withIndex = await measure(db, 'with index');
  const { rows: found } = await db.query(MY_BOOKINGS_SQL, [USER_ID]);
  await db.end();

  save('c-index.json', {
    recorded_at: new Date().toISOString(),
    bookings: counts,
    rows_returned: found.length,
    query: MY_BOOKINGS_SQL.trim(),
    without_index: without,
    with_index: withIndex,
  });
  // Every plan, in an easy to read form.
  save('c-index-plans.txt', [without, withIndex].flatMap(({ label, plans }) =>
    plans.map((plan, i) => `=== ${label}, run ${i + 1} ===\n${plan}\n`)).join('\n'));
  console.log({ without_ms: without.median_ms, with_ms: withIndex.median_ms });
}

main();
