import { useState } from 'react';
import { api } from './api.js';
import { ErrorMessage, Field } from './shared.jsx';

// Only shown to admins. The backend checks the role again.
export default function NewEventForm({ onCreated, onClose }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError('');
    try {
      await api('POST', '/events', {
        title: form.title,
        venue: form.venue,
        starts_at: new Date(`${form.date}T${form.time}`).toISOString(),
        seat_count: Number(form.seat_count),
        // The API counts in paise. Rounding removes errors like 19.99 * 100 = 1998.9999.
        price_paise: Math.round(Number(form.price) * 100),
      });
      onCreated();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="card new-event" onSubmit={submit}>
      <h2>New event</h2>
      <ErrorMessage>{error}</ErrorMessage>
      <Field label="Event name" name="title" maxLength={200} />
      <Field label="Venue" name="venue" maxLength={200} />
      <Field label="Date" name="date" type="date" />
      <Field label="Start time" name="time" type="time" />
      <Field label="Number of seats" name="seat_count" type="number" min={1} max={1000} />
      <Field label="Price per seat in ₹ (0 for a free event)" name="price" type="number" min={0} max={100000} step="0.01" />
      <div className="actions">
        <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Create event'}</button>
        <button type="button" className="link" onClick={onClose} disabled={busy}>Close</button>
      </div>
    </form>
  );
}
