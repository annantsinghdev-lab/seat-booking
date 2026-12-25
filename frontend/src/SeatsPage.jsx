import { useState } from 'react';
import { useLoad } from './useLoad.js';
import { LoadError, Loading, formatDate, formatPrice, seatNames } from './shared.jsx';

// initialSeats is the earlier selection when the user comes back from the confirmation page.
export default function SeatsPage({ event, initialSeats, onBack, onContinue }) {
  const { data, error, loading, reload } = useLoad(`/events/${event.id}/seats`);
  const [selectedIds, setSelectedIds] = useState(() => initialSeats.map((seat) => seat.id));

  // Seats that turn out to be booked after a reload drop out of the selection.
  const selected = data?.seats.filter((seat) => selectedIds.includes(seat.id) && !seat.booked) ?? [];

  function toggle(seat) {
    const ids = selected.map((s) => s.id);
    setSelectedIds(ids.includes(seat.id) ? ids.filter((id) => id !== seat.id) : [...ids, seat.id]);
  }

  const free = data?.seats.filter((seat) => !seat.booked).length;
  const total = event.price_paise * selected.length;
  return (
    <>
      <button className="link" onClick={onBack}>← All events</button>
      <h1>{event.title}</h1>
      <p className="muted">{event.venue}, {formatDate(event.starts_at)}</p>
      <p>Price per seat: <strong>{formatPrice(event.price_paise)}</strong></p>

      {loading && !data && <Loading />}
      {error && <LoadError message={error} onRetry={reload} />}

      {data && (
        <>
          <p>{free} of {data.seats.length} seats are free. Choose one or more. Taken seats are crossed out.</p>
          <div className="stage">Stage</div>
          <div className="seats">
            {data.seats.map((seat) => (
              <button
                key={seat.id}
                className="seat"
                disabled={seat.booked}
                data-booked={seat.booked}
                aria-pressed={selected.includes(seat)}
                aria-label={`Seat ${seat.seat_number}${seat.booked ? ', taken' : ''}`}
                onClick={() => toggle(seat)}
              >
                {seat.seat_number}
              </button>
            ))}
          </div>
          <div className="confirm">
            <button className="primary" disabled={selected.length === 0} onClick={() => onContinue(selected)}>
              {selected.length > 0
                ? `Continue with ${seatNames(selected)} (${formatPrice(total)})`
                : 'Choose seats to continue'}
            </button>
          </div>
        </>
      )}
    </>
  );
}
