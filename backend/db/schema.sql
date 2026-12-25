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

-- One payment for one or more seats. The statuses are explained in src/orders.js.
CREATE TABLE IF NOT EXISTS orders (
  id                  SERIAL PRIMARY KEY,
  user_id             INTEGER NOT NULL REFERENCES users (id),
  amount_paise        INTEGER NOT NULL CHECK (amount_paise > 0),
  status              TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'paid', 'expired', 'refund_due', 'refunded')),
  razorpay_order_id   TEXT UNIQUE,
  razorpay_payment_id TEXT UNIQUE,
  expires_at          TIMESTAMPTZ NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Prices were added later. Events that already existed get 500 rupees (50000 paise) once,
-- so they do not silently become free. The default for new rows is then set to 0.
ALTER TABLE events ADD COLUMN IF NOT EXISTS price_paise INTEGER NOT NULL DEFAULT 50000 CHECK (price_paise >= 0);
ALTER TABLE events ALTER COLUMN price_paise SET DEFAULT 0;

-- What was paid for this seat, and in which order. Free bookings have no order.
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS order_id INTEGER REFERENCES orders (id);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS price_paise INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS bookings_order_id_idx ON bookings (order_id);

-- pending: held while the user pays. expired: held, but never paid.
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_status_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_status_check
  CHECK (status IN ('pending', 'confirmed', 'cancelled', 'expired'));

-- The safety net: a seat can have many old bookings but only one that is held or confirmed.
CREATE UNIQUE INDEX IF NOT EXISTS bookings_one_active_per_seat
  ON bookings (seat_id) WHERE status IN ('pending', 'confirmed');
DROP INDEX IF EXISTS bookings_one_confirmed_per_seat;

-- Makes "my bookings" fast. Measured in benchmarks/c-index.js.
CREATE INDEX IF NOT EXISTS bookings_user_id_idx ON bookings (user_id);
