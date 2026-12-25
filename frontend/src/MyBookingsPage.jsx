import { useState } from 'react';
import { api } from './api.js';
import { useLoad } from './useLoad.js';
import { ErrorMessage, LoadError, Loading, formatDate } from './shared.jsx';

export default function MyBookingsPage() {
  const { data, error, loading, reload } = useLoad('/bookings/me');
  const [cancellingId, setCancellingId] = useState(null);
  const [cancelError, setCancelError] = useState('');

  async function cancel(booking) {
    if (!window.confirm(`Cancel seat ${booking.seat_number} for ${booking.title}?`)) return;
    setCancellingId(booking.id);
    setCancelError('');
    try {
      await api('DELETE', `/bookings/${booking.id}`);
    } catch (err) {
      setCancelError(err.message);
    }
    await reload();
    setCancellingId(null);
  }

  return (
    <>
      <h1>My bookings</h1>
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
            </div>
            {booking.status === 'confirmed' ? (
              <button className="danger" disabled={cancellingId !== null} onClick={() => cancel(booking)}>
                {cancellingId === booking.id ? 'Cancelling…' : 'Cancel'}
              </button>
            ) : (
              <span className="muted">Cancelled</span>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
