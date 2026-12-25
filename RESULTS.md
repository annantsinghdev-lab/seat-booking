# Results

**Where these numbers come from:** one virtual machine in the cloud (a development workspace), not a personal computer and not a production server. Your numbers will differ. Run the commands below to replace them with your own.

| Part | Value (from `machine.json`) |
|---|---|
| CPU | Intel(R) Xeon(R) Processor @ 2.30GHz, 4 logical CPUs |
| RAM | 15.7 GiB |
| System | Linux 6.18.44-fc-v5705 x64 |
| Node.js | v22.24.0 |
| PostgreSQL | 16.16 (Alpine, in Docker) |
| Docker | 29.10.2 |
| k6 | v2.4.0 |

All raw files are in [benchmarks/results](benchmarks/results). `node benchmarks/summary.js` reads them and writes [summary.md](benchmarks/results/summary.md), which has the same numbers as this page. Every benchmark was run once and no result was replaced.

## Setup

The benchmarks use a second copy of the app with its own database and ports, so your real data is not touched. Run from the project folder, after `npm ci` in `backend`:

```
cp benchmarks/.env.example benchmarks/.env
docker compose -p seat-bench --env-file benchmarks/.env up -d --build --wait
node --env-file=benchmarks/.env benchmarks/machine.js
```

Remove it afterwards with `docker compose -p seat-bench --env-file benchmarks/.env down -v`.

## A. Double booking

100 different users ask for the same seat at the same moment, for 20 fresh seats.

Command: `node --env-file=benchmarks/.env benchmarks/a-double-booking.js`
Raw file: `a-double-booking.json` (includes the status of every request)

| Result | Number |
|---|---|
| Requests | 2000 |
| Successful bookings (201) | 20 |
| Seat taken (409) | 1980 |
| Other errors | 0 |
| Confirmed bookings per seat, counted in the database | 1 on every seat |

Limit: all 100 requests are sent together, but the API has 10 database connections, so at most 10 compete inside PostgreSQL at one time. The others wait in the API.

## B. Test suite

Command: `node --env-file=.env benchmarks/b-tests.js` (uses the main `.env`, with its database running: `docker compose up -d --wait db`)
Raw files: `b-tests.json`, `b-coverage.json`, `b-tests-output.txt`

| Result | Number |
|---|---|
| Tests | 44 |
| Passing | 44 |
| Line coverage (backend `src`) | 94.7% (179 of 189 lines) |

Limit: `server.js`, which only starts the server, has no test and counts as 0%. The React code has no automated tests and is not part of this number.

## C. Index on bookings(user_id)

A separate database with 100,000 bookings (96,000 cancelled, 4,000 confirmed), 1,000 users and 5,000 seats. The "my bookings" query returns 100 rows for the tested user. One warm-up, then 10 runs of `EXPLAIN ANALYZE` each way.

Command: `node --env-file=benchmarks/.env benchmarks/c-index.js`
Raw files: `c-index.json`, `c-index-plans.txt` (all 20 plans)

| | Median execution time |
|---|---|
| Without the index | 5.936 ms |
| With the index | 1.272 ms |

What changed in the plan: "Seq Scan on bookings", which read and threw away 99,900 rows, became a "Bitmap Index Scan". Most of the time left is a scan of the 5,000 seats, which the index does not affect.

Plan without the index (run 5):

```
Sort  (cost=2131.68..2131.93 rows=100 width=48) (actual time=5.638..5.647 rows=100 loops=1)
  Sort Key: b.created_at DESC, b.id DESC
  Sort Method: quicksort  Memory: 32kB
  ->  Hash Join  (cost=141.72..2128.36 rows=100 width=48) (actual time=1.158..5.597 rows=100 loops=1)
        Hash Cond: (s.event_id = e.id)
        ->  Hash Join  (cost=140.50..2126.76 rows=100 width=30) (actual time=1.130..5.546 rows=100 loops=1)
              Hash Cond: (b.seat_id = s.id)
              ->  Seq Scan on bookings b  (cost=0.00..1986.00 rows=100 width=26) (actual time=0.043..4.427 rows=100 loops=1)
                    Filter: (user_id = 500)
                    Rows Removed by Filter: 99900
              ->  Hash  (cost=78.00..78.00 rows=5000 width=12) (actual time=1.066..1.067 rows=5000 loops=1)
                    Buckets: 8192  Batches: 1  Memory Usage: 279kB
                    ->  Seq Scan on seats s  (cost=0.00..78.00 rows=5000 width=12) (actual time=0.002..0.457 rows=5000 loops=1)
        ->  Hash  (cost=1.10..1.10 rows=10 width=26) (actual time=0.012..0.013 rows=10 loops=1)
              Buckets: 1024  Batches: 1  Memory Usage: 9kB
              ->  Seq Scan on events e  (cost=0.00..1.10 rows=10 width=26) (actual time=0.005..0.006 rows=10 loops=1)
Planning Time: 0.294 ms
Execution Time: 5.767 ms
```

Plan with the index (run 5):

```
Sort  (cost=427.22..427.47 rows=100 width=48) (actual time=0.922..0.928 rows=100 loops=1)
  Sort Key: b.created_at DESC, b.id DESC
  Sort Method: quicksort  Memory: 32kB
  ->  Hash Join  (cost=146.79..423.90 rows=100 width=48) (actual time=0.796..0.896 rows=100 loops=1)
        Hash Cond: (s.event_id = e.id)
        ->  Hash Join  (cost=145.57..422.30 rows=100 width=30) (actual time=0.779..0.863 rows=100 loops=1)
              Hash Cond: (b.seat_id = s.id)
              ->  Bitmap Heap Scan on bookings b  (cost=5.07..281.54 rows=100 width=26) (actual time=0.017..0.083 rows=100 loops=1)
                    Recheck Cond: (user_id = 500)
                    Heap Blocks: exact=100
                    ->  Bitmap Index Scan on bookings_user_id_idx  (cost=0.00..5.04 rows=100 width=0) (actual time=0.006..0.006 rows=100 loops=1)
                          Index Cond: (user_id = 500)
              ->  Hash  (cost=78.00..78.00 rows=5000 width=12) (actual time=0.744..0.745 rows=5000 loops=1)
                    Buckets: 8192  Batches: 1  Memory Usage: 279kB
                    ->  Seq Scan on seats s  (cost=0.00..78.00 rows=5000 width=12) (actual time=0.002..0.312 rows=5000 loops=1)
        ->  Hash  (cost=1.10..1.10 rows=10 width=26) (actual time=0.010..0.010 rows=10 loops=1)
              Buckets: 1024  Batches: 1  Memory Usage: 9kB
              ->  Seq Scan on events e  (cost=0.00..1.10 rows=10 width=26) (actual time=0.003..0.004 rows=10 loops=1)
Planning Time: 0.198 ms
Execution Time: 1.013 ms
```

## D. Load test

50 virtual users read `GET /events/:id/seats` for 60 seconds, 3 times. The event has 100 seats, half of them booked. k6 talks to the API directly, not through nginx.

Command: `node --env-file=benchmarks/.env benchmarks/d-load.js`
Raw files: `d-load-run-1.txt`, `d-load-run-2.txt`, `d-load-run-3.txt`

| Run | Requests per second | p95 latency | Error rate |
|---|---|---|---|
| **1 (median)** | **2784.913193** | **27.16 ms** | **0.00%** |
| 2 | 3148.151139 | 24.13 ms | 0.00% |
| 3 | 2571.68003 | 28.28 ms | 0.00% |

The median run is the middle one by requests per second. Every response was also checked for status 200 and 100 seats, and all passed.

Limit: k6, the API and PostgreSQL shared the same 4 CPUs, and there was no real network between them. The runs differ noticeably, so treat these as a rough guide for this machine only.
