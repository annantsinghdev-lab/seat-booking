// Records the computer and software versions the benchmarks ran on.
const os = require('node:os');
const { execSync } = require('node:child_process');
const { Client } = require('../backend/node_modules/pg');
const { save } = require('./common');

const run = (command) => execSync(command, { encoding: 'utf8' }).trim();

async function main() {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const { rows } = await db.query('SELECT version()');
  await db.end();

  save('machine.json', {
    recorded_at: new Date().toISOString(),
    cpu: os.cpus()[0].model.trim(),
    logical_cpus: os.cpus().length,
    ram_gib: Number((os.totalmem() / 1024 ** 3).toFixed(1)),
    os: `${os.type()} ${os.release()} ${os.arch()}`,
    node_running_scripts: process.version,
    node_in_backend_container: run('docker compose -p seat-bench exec -T backend node --version'),
    postgres: rows[0].version,
    docker: run('docker version --format {{.Server.Version}}'),
    k6: run('docker run --rm grafana/k6:2.4.0 version'),
  });
}

main();
