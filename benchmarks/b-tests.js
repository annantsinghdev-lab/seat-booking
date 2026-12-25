// B. Runs the backend test suite with coverage and saves Jest's own output.
// Uses the main app's .env, because the tests run on that database server.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { save } = require('./common');

const backend = path.join(__dirname, '../backend');
const reportFile = path.join(backend, 'coverage', 'jest-report.json');

const result = spawnSync(process.execPath, [
  'node_modules/jest/bin/jest.js', '--runInBand', '--coverage',
  '--json', `--outputFile=${reportFile}`,
], { cwd: backend, encoding: 'utf8' });

save('b-tests-output.txt', result.stderr + result.stdout.replace(/^\{.*$/ms, ''));
// Remove this computer's folder names from the saved reports.
const clean = (file) => fs.readFileSync(file, 'utf8').replaceAll(JSON.stringify(backend).slice(1, -1), 'backend');
save('b-tests.json', clean(reportFile));
save('b-coverage.json', clean(path.join(backend, 'coverage', 'coverage-summary.json')));
process.exitCode = result.status;
