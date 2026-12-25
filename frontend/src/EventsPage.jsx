import { useState } from 'react';
import { useLoad } from './useLoad.js';
import { LoadError, Loading, formatDate, formatPrice } from './shared.jsx';
import NewEventForm from './NewEventForm.jsx';

export default function EventsPage({ isAdmin, onOpen }) {
  const { data, error, loading, reload } = useLoad('/events');
  const [adding, setAdding] = useState(false);

  function created() {
    setAdding(false);
    reload();
  }

  return (
    <>
      <div className="page-head">
        <h1>Events</h1>
        {isAdmin && !adding && (
          <button className="primary" onClick={() => setAdding(true)}>New event</button>
        )}
      </div>
      {adding && <NewEventForm onCreated={created} onClose={() => setAdding(false)} />}
      {loading && !data && <Loading />}
      {error && <LoadError message={error} onRetry={reload} />}
      {data?.events.length === 0 && <p>There are no events yet.</p>}
      <ul className="events">
        {data?.events.map((event) => (
          <li key={event.id} className="card">
            <h2>{event.title}</h2>
            <p>{event.venue}</p>
            <p className="muted">{formatDate(event.starts_at)}</p>
            <p>{formatPrice(event.price_paise)}{event.price_paise > 0 && ' per seat'}</p>
            <button className="primary" onClick={() => onOpen(event)}>
              Choose seats<span className="sr-only"> for {event.title}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
