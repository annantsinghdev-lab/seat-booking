const path = require('node:path');
const express = require('express');
const api = require('./app');

// Serves the built React files and the API from one server, for hosts that run a single container.
// It follows the same rules as frontend/nginx.conf, which does this job in Docker Compose.
function createSite(webDir) {
  const site = express();
  site.disable('x-powered-by');

  // /api/events goes to the API as /events
  site.use('/api', api);

  // These file names contain a hash, so a file never changes. A missing one must be a 404.
  site.use('/assets', express.static(path.join(webDir, 'assets'), { immutable: true, maxAge: '1y' }));
  site.use('/assets', (req, res) => res.sendStatus(404));

  // Browsers must check for a new index.html every time.
  const noCache = (res) => res.set('Cache-Control', 'no-cache');
  site.use(express.static(webDir, { setHeaders: noCache }));
  site.get('/{*page}', (req, res) => {
    noCache(res);
    res.sendFile('index.html', { root: webDir, cacheControl: false });
  });
  return site;
}

module.exports = { createSite };
