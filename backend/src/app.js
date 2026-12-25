const express = require('express');
const { pool } = require('./db');
const { HttpError, errorHandler } = require('./errors');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));

// Docker uses this to know when the API is ready.
app.get('/health', async (req, res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'ok' });
});

app.use('/auth', require('./routes/auth'));
app.use('/events', require('./routes/events'));
app.use('/bookings', require('./routes/bookings'));
app.use('/orders', require('./routes/orders'));

app.use(() => {
  throw new HttpError(404, 'Not found');
});
app.use(errorHandler);

module.exports = app;
