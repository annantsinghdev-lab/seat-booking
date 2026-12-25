const app = require('./app');
const { pool } = require('./db');
const { port, webDir } = require('./config');
const { cleanUp } = require('./orders');
const { createSite } = require('./site');

// With WEB_DIR set, this server also serves the website.
const server = (webDir ? createSite(webDir) : app).listen(port, (err) => {
  if (err) throw err;
  console.log(`API is listening on port ${port}`);
});

// Finish orders whose time is up. The next run is planned only after this one ends.
let timer;
async function cleanUpLoop() {
  await cleanUp().catch((err) => console.error('Order clean-up failed:', err.message));
  timer = setTimeout(cleanUpLoop, 30_000).unref();
}
timer = setTimeout(cleanUpLoop, 1000).unref();

// Finish open requests before stopping, for example on "docker compose down".
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    clearTimeout(timer);
    server.close(() => pool.end());
  });
}
