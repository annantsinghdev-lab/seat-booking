# Interview notes

## 30-second explanation

This is a seat booking website. Users register, log in, pick one or more seats for an event, and can cancel them. Admins create events. The hard part is that two people may click the same seat at the same moment. I solve that inside PostgreSQL: each request locks the rows of the chosen seats, checks they are free, and inserts the bookings in one transaction. A unique index is a second safety net. I tested it with 100 users asking for the same seat at once, for 20 seats, and every seat ended with exactly one booking.

## The path of one booking request

This is the path for a free event. A paid event uses `POST /orders` with the same lock, and is confirmed after payment: see "How payment works" in the README.

1. The user picks one or more seats. React sends `POST /api/bookings` with `{ "seat_ids": [5, 6] }` and the login token.
2. nginx removes `/api` and passes the request to Express.
3. `requireLogin` checks the token's signature and expiry. The user id comes from the token, never from the body.
4. The seat ids must be different positive whole numbers, or the answer is 400.
5. The app takes a connection from the pool and runs `BEGIN`.
6. `SELECT ... FOR UPDATE` locks the seat rows in id order. Others asking for any of these seats now wait.
7. If any of the seats is held or booked: `ROLLBACK`, answer 409. If not: `INSERT`, `COMMIT`, answer 201.
8. The connection always goes back to the pool, and the page reloads the seat grid.

## Why each technology

- **PostgreSQL**: transactions, row locks and partial unique indexes, which this problem needs.
- **pg with plain SQL**: the lock and the transaction are visible in the code.
- **Express**: small and common, enough for twelve endpoints.
- **React with Vite**: the seat grid redraws from state, and Vite builds quickly.
- **JWT**: the API stores no sessions. **bcrypt**: slow on purpose, so stolen hashes are hard to crack.
- **Jest and Supertest**: test real HTTP requests against a real database.
- **Docker Compose**: one command starts everything. **GitHub Actions**: tests run on every push. **k6**: load tests.

## 15 likely questions

1. **What if two requests arrive together?** One gets the row lock. The other waits, then sees the booking and gets 409.
2. **Why have both a lock and a unique index?** The lock gives a clean check. The index protects the data even if other code forgets the lock.
3. **What is a partial unique index?** It only covers rows where the status is `pending` or `confirmed`, so a seat can have many cancelled bookings but only one active.
4. **Could the index alone be enough?** Yes. You could insert and turn the error into 409. The lock makes the steps easier to follow.
5. **Does the lock block the whole table?** No, only the rows of the chosen seats. Other seats can be booked, and reading the seat list is not blocked.
6. **Can this deadlock?** Not between bookings. One request can lock several seats, but always in id order, so two requests never each hold a seat the other is waiting for.
7. **Why not check in JavaScript first?** Another request could book between the check and the insert. With two servers, a lock in JavaScript would not work at all.
8. **What if the server crashes mid-booking?** PostgreSQL rolls back the unfinished transaction and frees the lock.
9. **Why mark as cancelled, not delete?** It keeps the history, and the seat becomes free because the index ignores cancelled rows.
10. **How do you stop someone cancelling my booking?** The `UPDATE` includes `user_id = $2` from the token. Someone else's booking gives 403.
11. **How do you prevent SQL injection?** Values are sent separately as `$1`, `$2`, never joined into the SQL.
12. **Can someone register as admin?** No. Register always writes `'user'`. The seed script creates the admin.
13. **What did the `user_id` index change?** The plan went from reading all 100,000 bookings to an index scan. The timings are in RESULTS.md.
14. **How did you test the unique index if the lock always wins?** A test inserts a booking without the lock and leaves it uncommitted. The API's insert waits on the index, then gets 409.
15. **What limits the speed?** One Node.js process and ten database connections. I would look at more backend copies and caching the seat list first.

## Known weaknesses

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
