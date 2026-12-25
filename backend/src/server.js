const app = require('./app');
const { pool } = require('./db');
const { port } = require('./config');

const server = app.listen(port, (err) => {
  if (err) throw err;
  console.log(`API is listening on port ${port}`);
});

// Finish open requests before stopping, for example on "docker compose down".
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => server.close(() => pool.end()));
}
