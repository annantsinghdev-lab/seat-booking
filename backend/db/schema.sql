-- Safe to run many times: nothing is dropped or overwritten.

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin'))
);

CREATE TABLE IF NOT EXISTS events (
  id        SERIAL PRIMARY KEY,
  title     TEXT NOT NULL,
  venue     TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS seats (
  id          SERIAL PRIMARY KEY,
  event_id    INTEGER NOT NULL REFERENCES events (id),
  seat_number INTEGER NOT NULL CHECK (seat_number > 0),
  UNIQUE (event_id, seat_number)
);

CREATE TABLE IF NOT EXISTS bookings (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users (id),
  seat_id    INTEGER NOT NULL REFERENCES seats (id),
  status     TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The safety net: a seat can have many cancelled bookings but only one confirmed.
CREATE UNIQUE INDEX IF NOT EXISTS bookings_one_confirmed_per_seat
  ON bookings (seat_id) WHERE status = 'confirmed';

-- Makes "my bookings" fast. Measured in benchmarks/c-index.js.
CREATE INDEX IF NOT EXISTS bookings_user_id_idx ON bookings (user_id);
