Machine: Intel(R) Xeon(R) Processor @ 2.30GHz, 4 logical CPUs, 15.7 GiB RAM

| Measurement | Result | Raw file |
|---|---|---|
| A. Requests sent | 2000 (100 for each of 20 seats) | a-double-booking.json |
| A. Successful bookings | 20 | a-double-booking.json |
| A. 409 answers | 1980 | a-double-booking.json |
| A. Other errors | 0 | a-double-booking.json |
| A. Confirmed bookings per seat (fewest / most) | 1 / 1 | a-double-booking.json |
| B. Tests passing | 44 of 44 | b-tests.json |
| B. Line coverage | 94.7% (179 of 189 lines) | b-coverage.json |
| C. Median without index | 5.936 ms | c-index.json |
| C. Median with index | 1.272 ms | c-index.json |
| D. Requests per second (median run, run 1) | 2784.913193 | d-load-run-1.txt |
| D. p95 latency (same run) | 27.16 ms | d-load-run-1.txt |
| D. Error rate (same run) | 0.00% | d-load-run-1.txt |

All load test runs:

| Run | Requests | Requests per second | p95 | Error rate | Checks passed |
|---|---|---|---|---|---|
| 1 | 167128 | 2784.913193 | 27.16 ms | 0.00% | 100.00% |
| 2 | 188955 | 3148.151139 | 24.13 ms | 0.00% | 100.00% |
| 3 | 154329 | 2571.68003 | 28.28 ms | 0.00% | 100.00% |
