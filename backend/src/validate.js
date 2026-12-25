// Small input checks. Each one returns a clean value or throws a 400 error.
const { HttpError } = require('./errors');

const MAX_ID = 2147483647; // largest PostgreSQL INTEGER
const MAX_SEATS = 1000;

function text(value, name, maxLength) {
  // PostgreSQL cannot store the \0 character in text.
  if (typeof value !== 'string' || !value.trim() || value.includes('\0')) {
    throw new HttpError(400, `${name} is required`);
  }
  const clean = value.trim();
  if (clean.length > maxLength) {
    throw new HttpError(400, `${name} must be at most ${maxLength} characters`);
  }
  return clean;
}

function email(value) {
  const clean = text(value, 'Email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    throw new HttpError(400, 'Email is not valid');
  }
  return clean;
}

function newPassword(value) {
  // bcrypt only uses the first 72 bytes, so longer passwords are refused.
  if (typeof value !== 'string' || value.length < 8 || Buffer.byteLength(value) > 72) {
    throw new HttpError(400, 'Password must be 8 to 72 characters');
  }
  return value;
}

function wholeNumber(value, name, max) {
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw new HttpError(400, `${name} must be a whole number from 1 to ${max}`);
  }
  return value;
}

// For ids in the URL, which arrive as text.
function idParam(value) {
  return wholeNumber(/^\d+$/.test(value) ? Number(value) : NaN, 'Id', MAX_ID);
}

function futureDate(value) {
  const looksRight = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value);
  const date = new Date(looksRight ? value : NaN);
  if (Number.isNaN(date.getTime())) {
    throw new HttpError(400, 'starts_at must be a date like 2030-01-31T19:30:00Z');
  }
  if (date <= new Date()) throw new HttpError(400, 'starts_at must be in the future');
  return date;
}

module.exports = {
  text,
  email,
  newPassword,
  idParam,
  futureDate,
  seatId: (value) => wholeNumber(value, 'seat_id', MAX_ID),
  seatCount: (value) => wholeNumber(value, 'seat_count', MAX_SEATS),
};
