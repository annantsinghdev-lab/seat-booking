// Checks the login token on requests that need one.
const jwt = require('jsonwebtoken');
const { jwtSecret } = require('./config');
const { HttpError } = require('./errors');

function createToken(user) {
  return jwt.sign({ role: user.role }, jwtSecret, { subject: String(user.id), expiresIn: '2h' });
}

function requireLogin(req, res, next) {
  const [type, token] = (req.headers.authorization || '').split(' ');
  if (type !== 'Bearer' || !token) throw new HttpError(401, 'Please log in');
  try {
    const payload = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
    req.user = { id: Number(payload.sub), role: payload.role };
  } catch {
    throw new HttpError(401, 'Your login has expired. Please log in again');
  }
  next();
}

function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') throw new HttpError(403, 'Only admins can do this');
  next();
}

module.exports = { createToken, requireLogin, requireAdmin };
