// Stops the app at once if a required setting is missing.
function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Copy .env.example to .env first.`);
  return value;
}

module.exports = {
  databaseUrl: required('DATABASE_URL'),
  jwtSecret: required('JWT_SECRET'),
  // Without these the app still runs, but paid events cannot be booked.
  razorpayKeyId: process.env.RAZORPAY_KEY_ID,
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET,
  // Folder with the built website. Only set when one container serves everything.
  webDir: process.env.WEB_DIR,
  port: Number(process.env.PORT) || 3000,
};
