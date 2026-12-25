// Runs once before all tests: gives them a fresh, separate database.
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');

async function run(connectionString, sql) {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

module.exports = async () => {
  const testUrl = process.env.TEST_DATABASE_URL;
  if (!testUrl) throw new Error('TEST_DATABASE_URL is not set');

  // The test database is deleted below, so refuse anything not named *_test.
  const name = new URL(testUrl).pathname.slice(1);
  if (!/^\w+_test$/.test(name)) throw new Error('The test database name must end with _test');

  const serverUrl = new URL(testUrl);
  serverUrl.pathname = '/postgres';
  await run(serverUrl.href, `DROP DATABASE IF EXISTS ${name}`);
  await run(serverUrl.href, `CREATE DATABASE ${name}`);
  await run(testUrl, fs.readFileSync(path.join(__dirname, '../db/schema.sql'), 'utf8'));
};
