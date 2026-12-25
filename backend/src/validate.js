// Small input checks. Each one returns a clean value or throws a 400 error.
const { HttpError } = require('./errors');

const MAX_ID = 2147483647; // largest PostgreSQL INTEGER
const MAX_SEATS = 1000;
const MAX_PRICE_PAISE = 10_000_000;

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

// In paise (100 paise = 1 rupee), so amounts are always whole numbers. 0 means free.
function pricePaise(value) {
  // Razorpay cannot charge less than 1 rupee.
  if (!Number.isInteger(value) || value < 0 || value > MAX_PRICE_PAISE || (value > 0 && value < 100)) {
    throw new HttpError(400, 'Price per seat must be 0 for a free event, or from 1 to 100000 rupees');
  }
  return value;
}

// For booking several seats at once. No event has more than MAX_SEATS seats.
function seatIds(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_SEATS) {
    throw new HttpError(400, `seat_ids must be a list of 1 to ${MAX_SEATS} seat ids`);
  }
  value.forEach((id) => wholeNumber(id, 'Each seat id', MAX_ID));
  if (new Set(value).size !== value.length) {
    throw new HttpError(400, 'seat_ids must not contain the same seat twice');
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
  pricePaise,
  seatIds,
  seatId: (value) => wholeNumber(value, 'seat_id', MAX_ID),
  seatCount: (value) => wholeNumber(value, 'seat_count', MAX_SEATS),
};
