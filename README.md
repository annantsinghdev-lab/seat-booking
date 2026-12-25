# Seat Booking System

Users register, log in, choose a seat for an event and can cancel it. Admins create events.

**The problem:** two people can click the same seat at the same moment. A simple "is it free? then book it" check can say yes to both. This project makes sure only one of them gets the seat.

## Features

- Register and log in (bcrypt password hashes, JWT tokens)
- Event list, clickable seat grid, and "my bookings" with cancel
- Admins create events, and the seats are created with them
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
    text status "confirmed or cancelled"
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
| `POST /events` | admin | Creates an event and its seats (`title`, `venue`, `starts_at`, `seat_count`) |
| `POST /bookings` | logged in | Books a seat (`seat_id`) |
| `GET /bookings/me` | logged in | Lists your bookings |
| `DELETE /bookings/:id` | owner | Marks your booking as cancelled |

Send the token as `Authorization: Bearer <token>`. The API is on port 3000, and the website reaches it through `/api`.

## How double booking is prevented

The code is in [backend/src/routes/bookings.js](backend/src/routes/bookings.js). There are two layers:

1. **A row lock.** One transaction runs `SELECT ... FOR UPDATE` on the seat, checks for a confirmed booking, inserts the new one and commits. A second request for that seat waits at the lock. When it continues, it sees the booking and gets 409.
2. **A partial unique index.** PostgreSQL itself refuses a second confirmed booking for a seat, even if some code forgets the lock. The API turns that error into 409 too.

```sql
CREATE UNIQUE INDEX bookings_one_confirmed_per_seat
  ON bookings (seat_id) WHERE status = 'confirmed';
```

Any error causes a rollback, and the database connection is always released.

## Results

Measured on a 4-CPU cloud virtual machine (Intel Xeon 2.30GHz, 15.7 GiB RAM), not a production server.

| Measurement | Result |
|---|---|
| 100 users at once for one seat, repeated for 20 seats | 20 bookings, 1980 "seat taken" answers, 0 other errors |
| Confirmed bookings per seat in the database | exactly 1 on all 20 seats |
| Backend tests | 44 of 44 passing, 94.7% line coverage |
| "My bookings" query with 100,000 bookings, median of 10 | 5.936 ms without the index, 1.272 ms with it |
| Seat list with 50 users for 60 seconds, median of 3 runs | 2784.913193 requests per second, p95 27.16 ms, 0.00% errors |

The commands, raw files and limits of each test are in [RESULTS.md](RESULTS.md). Known weaknesses are listed in [INTERVIEW.md](INTERVIEW.md).
