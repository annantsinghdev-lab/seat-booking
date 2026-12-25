// Reads the raw files in benchmarks/results and prints the final numbers.
// Nothing is typed by hand here: every value comes from a raw file.
const { save, read } = require('./common');

const json = (file) => JSON.parse(read(file));

// k6 prints times such as 850.1µs, 45.59ms or 1.2s. Convert them to ms.
function toMs(text) {
  const [, value, unit] = text.match(/^([\d.]+)(µs|ms|s)$/);
  return Number(value) * { 'µs': 0.001, ms: 1, s: 1000 }[unit];
}

function loadRun(run) {
  const text = read(`d-load-run-${run}.txt`);
  const pick = (pattern) => text.match(pattern)[1];
  return {
    run,
    requests: Number(pick(/http_reqs\.+: (\d+)/)),
    perSecond: Number(pick(/http_reqs\.+: \d+\s+([\d.]+)\/s/)),
    p95ms: toMs(pick(/http_req_duration\.+:.*?p\(95\)=(\S+)/)),
    errorRate: pick(/http_req_failed\.+: ([\d.]+%)/),
    checksPassed: pick(/checks_succeeded\.+: ([\d.]+%)/),
  };
}

const machine = json('machine.json');
const a = json('a-double-booking.json').totals;
const tests = json('b-tests.json');
const lines = json('b-coverage.json').total.lines;
const c = json('c-index.json');
const runs = [1, 2, 3].map(loadRun);
// The median run is the middle one by requests per second.
const middle = [...runs].sort((x, y) => x.perSecond - y.perSecond)[1];

const rows = [
  ['A. Requests sent', `${a.requests} (${a.requests / a.seats} for each of ${a.seats} seats)`, 'a-double-booking.json'],
  ['A. Successful bookings', a.successes, 'a-double-booking.json'],
  ['A. 409 answers', a.conflicts_409, 'a-double-booking.json'],
  ['A. Other errors', a.other_errors, 'a-double-booking.json'],
  ['A. Confirmed bookings per seat (fewest / most)', `${a.fewest_confirmed_on_a_seat} / ${a.most_confirmed_on_a_seat}`, 'a-double-booking.json'],
  ['B. Tests passing', `${tests.numPassedTests} of ${tests.numTotalTests}`, 'b-tests.json'],
  ['B. Line coverage', `${lines.pct}% (${lines.covered} of ${lines.total} lines)`, 'b-coverage.json'],
  ['C. Median without index', `${c.without_index.median_ms} ms`, 'c-index.json'],
  ['C. Median with index', `${c.with_index.median_ms} ms`, 'c-index.json'],
  [`D. Requests per second (median run, run ${middle.run})`, middle.perSecond, `d-load-run-${middle.run}.txt`],
  ['D. p95 latency (same run)', `${middle.p95ms} ms`, `d-load-run-${middle.run}.txt`],
  ['D. Error rate (same run)', middle.errorRate, `d-load-run-${middle.run}.txt`],
];

save('summary.md', [
  `Machine: ${machine.cpu}, ${machine.logical_cpus} logical CPUs, ${machine.ram_gib} GiB RAM`,
  '',
  '| Measurement | Result | Raw file |',
  '|---|---|---|',
  ...rows.map((row) => `| ${row.join(' | ')} |`),
  '',
  'All load test runs:',
  '',
  '| Run | Requests | Requests per second | p95 | Error rate | Checks passed |',
  '|---|---|---|---|---|---|',
  ...runs.map((r) => `| ${r.run} | ${r.requests} | ${r.perSecond} | ${r.p95ms} ms | ${r.errorRate} | ${r.checksPassed} |`),
  '',
].join('\n'));
console.log(read('summary.md'));
