// D. Runs the k6 load test 3 times, using k6 in Docker.
// k6 joins the app's Docker network, so it talks to the backend directly.
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { save, must, adminLogin, newEvent, newUsers } = require('./common');

const RUNS = 3;

async function main() {
  // One event with 100 seats, half of them booked.
  const event = await newEvent(await adminLogin(), 'Load benchmark', 100);
  const [token] = await newUsers(1);
  for (const seat of event.seats.slice(0, 50)) {
    await must(201, 'POST', '/bookings', token, { seat_id: seat.id });
  }

  for (let run = 1; run <= RUNS; run += 1) {
    console.log(`Run ${run} of ${RUNS}, about 60 seconds...`);
    const k6 = spawnSync('docker', [
      'run', '--rm', '-i', '--network', 'seat-bench_default', '-e', `EVENT_ID=${event.id}`,
      '-v', `${path.join(__dirname, 'd-load.k6.js')}:/test.js:ro`,
      'grafana/k6:2.4.0', 'run', '--quiet', '--no-color', '--summary-mode=full', '/test.js',
    ], { encoding: 'utf8' });
    save(`d-load-run-${run}.txt`, k6.stdout + k6.stderr);
    if (k6.status !== 0) throw new Error(`k6 stopped with code ${k6.status}`);
  }
}

main();
