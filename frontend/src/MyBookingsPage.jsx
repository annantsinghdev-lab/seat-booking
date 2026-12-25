import { useState } from 'react';
import { api } from './api.js';
import { useLoad } from './useLoad.js';
import { ErrorMessage, REFUND_MESSAGE, LoadError, Loading, formatDate, formatPrice } from './shared.jsx';

export default function MyBookingsPage({ paymentResult }) {
  const { data, error, loading, reload } = useLoad('/bookings/me');
  const [cancellingId, setCancellingId] = useState(null);
  const [cancelError, setCancelError] = useState('');

  async function cancel(booking) {
    const held = booking.status === 'pending';
    const question = held
      ? `Release all seats of this unpaid order for ${booking.title}?`
      : `Cancel seat ${booking.seat_number} for ${booking.title}?${
        booking.price_paise > 0 ? ` ${formatPrice(booking.price_paise)} will be refunded.` : ''}`;
    if (!window.confirm(question)) return;
    setCancellingId(booking.id);
    setCancelError('');
    try {
      await api('DELETE', held ? `/orders/${booking.order_id}` : `/bookings/${booking.id}`);
    } catch (err) {
      setCancelError(err.message);
    }
    await reload();
    setCancellingId(null);
  }

  return (
    <>
      <h1>My bookings</h1>
      {paymentResult === 'paid' && <p className="message success" role="status">Payment received. You are booked.</p>}
      {paymentResult === 'checking' && (
        <p className="message notice" role="status">
          Your payment is still being checked. Do not pay again. Your seats will show as booked in about 15 minutes.
        </p>
      )}
      {(paymentResult === 'refunded' || paymentResult === 'refund_due') && <ErrorMessage>{REFUND_MESSAGE}</ErrorMessage>}
      <ErrorMessage>{cancelError}</ErrorMessage>
      {loading && !data && <Loading />}
      {error && <LoadError message={error} onRetry={reload} />}
      {data?.bookings.length === 0 && <p>You have no bookings yet. Open an event to choose a seat.</p>}
      <ul className="bookings">
        {data?.bookings.map((booking) => (
          <li key={booking.id} className="card booking">
            <div>
              <h2>{booking.title}, seat {booking.seat_number}</h2>
              <p className="muted">{booking.venue}, {formatDate(booking.starts_at)}</p>
              {booking.price_paise > 0 && <p>{formatPrice(booking.price_paise)}</p>}
              {booking.status === 'pending' && <p className="muted">Held, waiting for payment</p>}
            </div>
            {booking.status !== 'cancelled' ? (
              <button className="danger" disabled={cancellingId !== null} onClick={() => cancel(booking)}>
                {cancellingId === booking.id ? 'Please wait…' : booking.status === 'pending' ? 'Release' : 'Cancel'}
              </button>
            ) : (
              <span className="muted">Cancelled{booking.price_paise > 0 && ', refunded'}</span>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
