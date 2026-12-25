// Creates the tables, one admin and some sample events. Safe to run many times.
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcrypt');
const { pool, withTransaction } = require('../src/db');
const { createEvent } = require('../src/events');

const DAY = 24 * 60 * 60 * 1000;
const SAMPLE_EVENTS = [
  { title: 'Jazz Night', venue: 'City Hall', days: 14, seats: 40, pricePaise: 50000 },
  { title: 'Tech Conference', venue: 'Convention Centre', days: 30, seats: 100, pricePaise: 150000 },
  { title: 'Stand-up Comedy', venue: 'Small Theatre', days: 45, seats: 24, pricePaise: 30000 },
];

async function setup() {
  await pool.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set');
  }
  await pool.query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ('Admin', $1, $2, 'admin') ON CONFLICT (email) DO NOTHING`,
    [ADMIN_EMAIL.toLowerCase(), await bcrypt.hash(ADMIN_PASSWORD, 10)]
  );

  // All sample events are added together, and only when there are no events yet.
  await withTransaction(async (client) => {
    const { rows } = await client.query('SELECT 1 FROM events LIMIT 1');
    if (rows.length > 0) return;
    for (const event of SAMPLE_EVENTS) {
      const startsAt = new Date(Date.now() + event.days * DAY);
      await createEvent(client, { ...event, startsAt });
    }
  });
}

setup()
  .then(() => console.log('Database is ready'))
  .catch((err) => {
    console.error('Database setup failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
