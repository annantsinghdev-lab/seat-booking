const express = require('express');
const bcrypt = require('bcrypt');
const { pool } = require('../db');
const { createToken } = require('../auth');
const { HttpError, UNIQUE_VIOLATION } = require('../errors');
const validate = require('../validate');

const router = express.Router();
const BCRYPT_ROUNDS = 10;

// Compared against when the email is unknown, so both cases take similar time.
const DUMMY_HASH = bcrypt.hashSync('not a real password', BCRYPT_ROUNDS);

router.post('/register', async (req, res) => {
  const body = req.body || {};
  const name = validate.text(body.name, 'Name', 100);
  const email = validate.email(body.email);
  const hash = await bcrypt.hash(validate.newPassword(body.password), BCRYPT_ROUNDS);

  try {
    // The role is fixed here, so a "role" sent by the caller is ignored.
    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, 'user') RETURNING id, name, email, role`,
      [name, email, hash]
    );
    res.status(201).json({ user: rows[0] });
  } catch (err) {
    if (err.code === UNIQUE_VIOLATION) throw new HttpError(409, 'This email is already registered');
    throw err;
  }
});

router.post('/login', async (req, res) => {
  const body = req.body || {};
  const email = validate.email(body.email);
  if (typeof body.password !== 'string') throw new HttpError(400, 'Password is required');

  const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
  const user = rows[0];
  const passwordOk = await bcrypt.compare(body.password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !passwordOk) throw new HttpError(401, 'Wrong email or password');

  res.json({
    token: createToken(user),
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  });
});

module.exports = router;
