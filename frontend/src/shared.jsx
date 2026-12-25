// Small pieces used on several pages.
export function ErrorMessage({ children }) {
  return children ? <p className="message error" role="alert">{children}</p> : null;
}

export function Loading() {
  return <p className="loading" role="status">Loading…</p>;
}

export function LoadError({ message, onRetry }) {
  return (
    <div className="message error" role="alert">
      {message} <button className="link" onClick={onRetry}>Try again</button>
    </div>
  );
}

export function Field({ label, ...input }) {
  return (
    <label className="field">
      {label}
      <input required {...input} />
    </label>
  );
}

export const REFUND_MESSAGE = 'Your payment arrived after the seats were released, and someone else took one. '
  + 'Nothing was booked, and your money will be refunded.';

export function formatPrice(paise) {
  if (paise === 0) return 'Free';
  return (paise / 100).toLocaleString('en-IN', {
    style: 'currency', currency: 'INR', minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
  });
}

export const seatNames = (seats) =>
  `${seats.length === 1 ? 'seat' : 'seats'} ${seats.map((seat) => seat.seat_number).join(', ')}`;

export function formatDate(value) {
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
