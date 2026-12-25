# Seat Booking System

[![Tests](https://github.com/annantsinghdev-lab/seat-booking/actions/workflows/tests.yml/badge.svg)](https://github.com/annantsinghdev-lab/seat-booking/actions/workflows/tests.yml)

Users register, log in, choose one or more seats for an event, pay with Razorpay and can cancel them. Admins create events.

**The problem:** two people can click the same seat at the same moment. A simple "is it free? then book it" check can say yes to both. This project makes sure only one of them gets the seat.

**The result:** with 100 users requesting the same seat at once, repeated for 20 seats, every seat ended with exactly one booking. See [Results](#results).

![Seat selection page: free, taken and selected seats](docs/seat-grid.png)

## Features

- Register and log in (bcrypt password hashes, JWT tokens)
- Event list, clickable seat grid, and "my bookings" with cancel
- Admins create events with a name, venue, date, time, number of seats and price per seat
- A confirmation page, then payment with Razorpay (test mode). Seats are held for 12 minutes while the user pays
- Cancelling a paid seat refunds it
- A taken seat gives a clear 409 answer, and a cancelled seat can be booked again
- Tests against a real PostgreSQL database, run by GitHub Actions on every push

**Stack:** Node.js, Express, PostgreSQL (`pg`, plain SQL), React with Vite, Jest, Supertest, Docker Compose, GitHub Actions, k6.

## How to run

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/). First copy the settings file (once), and change the passwords and `JWT_SECRET` in `.env`:

```
cp .env.example .env
```

Then one command starts the database, the API and the website:

```
docker compose up --build
```

Open <http://localhost:8080>. Register as a normal user, or log in as the admin with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from your `.env`. Set these before the first start: the admin is created only once.

Stop with `docker compose down`. Add `-v` to also delete the data.

### Set up payments

Free events work without this. For paid events, create a [Razorpay](https://dashboard.razorpay.com/) account, switch the dashboard to **Test mode**, and generate a key under Account & Settings > Websites & API keys. Put both values in `.env`, then run `docker compose up -d`:

```
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
```

No real money moves in test mode. Pay with the card `4100 2800 0000 1007`, any future expiry date, any CVV, then click **Success** on the demo bank page. UPI only offers a QR code, because typing a UPI id was ended by NPCI in February 2026, and a real UPI app cannot pay a test QR code.

### Put it on Render

[render.yaml](render.yaml) describes one free web service and one free PostgreSQL database.
The root [Dockerfile](Dockerfile) puts the website and the API in one container.

1. Open <https://render.com/deploy?repo=https://github.com/annantsinghdev-lab/seat-booking> and sign in.
2. Fill in `ADMIN_EMAIL`, `ADMIN_PASSWORD` (use a strong one) and the two Razorpay keys.
   Render makes `JWT_SECRET` and the database password itself.
3. Click **Deploy Blueprint**.

On the free plan the site sleeps after 15 minutes without visitors, and the next visit takes about
a minute. The free database expires after 30 days and has no backups.

### Run the tests

This needs Node.js 22.9 or newer and the database running. The tests use their own database, `booking_test`, which is deleted and created again on each run.

```
docker compose up -d --wait db
cd backend
npm ci
npm test
```

### Work on the frontend

With the app running, `cd frontend`, `npm ci`, `npm run dev`, then open the address it prints. It expects the API on port 3000.

## Tables

```mermaid
erDiagram
  users ||--o{ bookings : makes
  users ||--o{ orders : pays
  orders |o--o{ bookings : "pays for"
  events ||--|{ seats : has
  seats ||--o{ bookings : "is booked in"

  users {
    int id PK
    text name
    text email UK
    text password_hash
    text role "user or admin"
  }
  events {
    int id PK
    text title
    text venue
    timestamptz starts_at
    int price_paise "per seat, 0 is free"
  }
  orders {
    int id PK
    int user_id FK
    int amount_paise
    text status "pending, paid, expired, refund_due or refunded"
    text razorpay_order_id UK
    text razorpay_payment_id UK
    timestamptz expires_at
  }
  seats {
    int id PK
    int event_id FK
    int seat_number "unique within an event"
  }
  bookings {
    int id PK
    int user_id FK
    int seat_id FK
    int order_id FK "empty if free"
    int price_paise
    text status "pending, confirmed, cancelled or expired"
    timestamptz created_at
  }
```

The schema is in [backend/db/schema.sql](backend/db/schema.sql).

## API

| Request | Who | What it does |
|---|---|---|
| `POST /auth/register` | anyone | Creates an account, always with the role `user` |
| `POST /auth/login` | anyone | Returns a token |
| `GET /events` | anyone | Lists events |
| `GET /events/:id/seats` | anyone | Lists seats, and which are booked |
| `POST /events` | admin | Creates an event and its seats (`title`, `venue`, `starts_at`, `seat_count`, `price_paise`) |
| `POST /bookings` | logged in | Books seats of a free event: several, all or none (`seat_ids`), or one (`seat_id`) |
| `POST /orders` | logged in | Holds seats of a paid event and starts a payment (`seat_ids`) |
| `POST /orders/:id/verify` | owner | Checks Razorpay's signature and confirms the bookings |
| `POST /orders/:id/callback` | Razorpay's page | The same check after the bank page, then a redirect to the site |
| `DELETE /orders/:id` | owner | Gives up an unpaid order and frees its seats |
| `GET /bookings/me` | logged in | Lists your bookings |
| `DELETE /bookings/:id` | owner | Marks your booking as cancelled, and refunds it if it was paid |

Send the token as `Authorization: Bearer <token>`. The API is on port 3000, and the website reaches it through `/api`.

## How double booking is prevented

The code is in [backend/src/seats.js](backend/src/seats.js). There are two layers:

1. **A row lock.** One transaction runs `SELECT ... FOR UPDATE` on the chosen seats, checks for held or confirmed bookings, inserts the new ones and commits. If any seat is taken, none are booked. Seats are always locked in id order, so overlapping requests cannot deadlock. A second request for that seat waits at the lock. When it continues, it sees the booking and gets 409.
2. **A partial unique index.** PostgreSQL itself refuses a second held or confirmed booking for a seat, even if some code forgets the lock. The API turns that error into 409 too.

```sql
CREATE UNIQUE INDEX bookings_one_active_per_seat
  ON bookings (seat_id) WHERE status IN ('pending', 'confirmed');
```

Any error causes a rollback, and the database connection is always released.

## How payment works

The code is in [backend/src/orders.js](backend/src/orders.js).

1. **Pay** creates an order. The seats become `pending` bookings, so nobody else can take them. The amount comes from the database, never from the browser.
2. Razorpay's window takes the payment. The API never sees card details.
3. The bank page opens in the same tab. Then the browser comes back with a payment id and a signature. The API checks the signature with the secret key, then confirms the bookings.
4. Every 30 seconds the API looks for orders whose 12 minutes are over. It asks Razorpay if they were paid, in case the browser was closed too early, then confirms them or frees the seats.
5. If a payment arrives after the seats were freed and taken by someone else, it is refunded in full.

## Results

Measured on a 4-CPU cloud virtual machine (Intel Xeon 2.30GHz, 15.7 GiB RAM), not a production server.

| Measurement | Result |
|---|---|
| 100 users at once for one seat, repeated for 20 seats | 20 bookings, 1980 "seat taken" answers, 0 other errors |
| Confirmed bookings per seat in the database | exactly 1 on all 20 seats |
| Backend tests | 44 of 44 passing, 94.7% line coverage |
| "My bookings" query with 100,000 bookings, median of 10 | 5.936 ms without the index, 1.272 ms with it |
| Seat list with 50 users for 60 seconds, median of 3 runs | 2,785 requests per second, p95 27.16 ms, 0.00% errors |

The commands, raw files and limits of each test are in [RESULTS.md](RESULTS.md).

## Known limitations

- No limit on login attempts, so passwords can be guessed by brute force.
- The token is in `localStorage`, so a script injected into the page could steal it. It cannot be cancelled before its 2 hours end.
- The role is inside the token, so removing an admin only takes effect when the token expires.
- No HTTPS, email check or password reset.
- Payments use Razorpay's test mode and no webhook. A payment that only succeeds after its order expired, with the browser closed, is not noticed.
- A user can hold many seats for 12 minutes without paying, again and again.
- A user can book any number of seats, and can still book an event that has already started.
- The seat grid is not live. It updates after a reload or a booking attempt.
- No automated tests for the React pages, and no paging on lists.
- The benchmarks ran on one machine, with the load generator sharing its CPU.
