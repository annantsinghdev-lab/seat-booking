import { useState } from 'react';
import { api } from './api.js';
import { useLoad } from './useLoad.js';
import { ErrorMessage, LoadError, Loading, formatDate } from './shared.jsx';

export default function SeatsPage({ event, onBack }) {
  const { data, error, loading, reload } = useLoad(`/events/${event.id}/seats`);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [success, setSuccess] = useState('');

  function choose(seat) {
    setSelected(seat);
    setBookingError('');
    setSuccess('');
  }

  async function book() {
    setBusy(true);
    setBookingError('');
    try {
      await api('POST', '/bookings', { seat_id: selected.id });
      setSuccess(`Seat ${selected.seat_number} is booked.`);
    } catch (err) {
      setBookingError(err.status === 409
        ? `Seat ${selected.seat_number} was just taken. Please choose another one.`
        : err.message);
    }
    setSelected(null);
    // Reload either way, so the grid shows what is really free.
    await reload();
    setBusy(false);
  }

  const free = data?.seats.filter((seat) => !seat.booked).length;
  return (
    <>
      <button className="link" onClick={onBack}>← All events</button>
      <h1>{event.title}</h1>
      <p className="muted">{event.venue}, {formatDate(event.starts_at)}</p>

      <ErrorMessage>{bookingError}</ErrorMessage>
      {success && <p className="message success" role="status">{success}</p>}
      {loading && !data && <Loading />}
      {error && <LoadError message={error} onRetry={reload} />}

      {data && (
        <>
          <p>{free} of {data.seats.length} seats are free. Booked seats are crossed out.</p>
          <div className="stage">Stage</div>
          <div className="seats">
            {data.seats.map((seat) => (
              <button
                key={seat.id}
                className="seat"
                disabled={seat.booked || busy}
                data-booked={seat.booked}
                aria-pressed={selected?.id === seat.id}
                aria-label={`Seat ${seat.seat_number}${seat.booked ? ', booked' : ''}`}
                onClick={() => choose(seat)}
              >
                {seat.seat_number}
              </button>
            ))}
          </div>
          <div className="confirm">
            <button className="primary" disabled={!selected || busy} onClick={book}>
              {busy ? 'Booking…' : selected ? `Book seat ${selected.seat_number}` : 'Choose a seat to book'}
            </button>
          </div>
        </>
      )}
    </>
  );
}
