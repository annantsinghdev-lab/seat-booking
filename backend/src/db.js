const { Pool } = require('pg');
const { databaseUrl } = require('./config');

const pool = new Pool({ connectionString: databaseUrl, max: 10 });

// An idle connection can drop (for example when the database restarts).
// Without this handler that would crash the whole app.
pool.on('error', (err) => console.error('Idle database connection failed:', err.message));

// Runs work(client) between BEGIN and COMMIT.
// Any error causes a ROLLBACK, and the connection is always released.
async function withTransaction(work) {
  const client = await pool.connect();
  let brokenConnection;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      brokenConnection = rollbackError;
    }
    throw err;
  } finally {
    // Passing an error tells the pool to throw this connection away.
    client.release(brokenConnection);
  }
}

module.exports = { pool, withTransaction };
