import { useEffect, useState } from 'react';
import { api } from './api.js';
import { openCheckout, saveCheckout } from './checkout.js';
import { ErrorMessage, REFUND_MESSAGE, formatDate, formatPrice, seatNames } from './shared.jsx';

const heldUntil = (order) => `Your seats are held until ${
  new Date(order.deadline).toLocaleTimeString(undefined, { timeStyle: 'short' })}.`;

// Shows what the user is about to book, then takes the payment.
// initialOrder is an unfinished order, when the user comes back from the bank page.
export default function ConfirmPage({ event, seats, user, initialOrder, paymentFailed, onBack, onShowBookings }) {
  const [order, setOrder] = useState(initialOrder); // holds the seats once the user clicks Pay
  const [payment, setPayment] = useState(null); // Razorpay's answer, until our server accepts it
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(paymentFailed ? 'The payment did not go through. You can try again.' : '');
  const [notice, setNotice] = useState(initialOrder ? heldUntil(initialOrder) : '');
  const [result, setResult] = useState(''); // 'booked' or 'refund'

  // Keep the order while the browser is on the bank page. Leaving this page normally forgets it.
  useEffect(() => {
    saveCheckout(order && { userId: user.id, event, seats, order });
    return () => saveCheckout(null);
  }, [order, user.id, event, seats]);

  const seatIds = seats.map((seat) => seat.id);
  const total = event.price_paise * seats.length;
  const free = total === 0;

  // Shows the last page if the order is finished. Returns false if it is not.
  function finish(status) {
    if (status === 'paid') setResult('booked');
    else if (status === 'refunded' || status === 'refund_due') setResult('refund');
    else return false;
    setOrder(null);
    return true;
  }

  // Runs one action at a time and shows its error.
  async function run(action) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  async function verify(answer) {
    const { status } = await api('POST', `/orders/${answer.orderId}/verify`, {
      razorpay_payment_id: answer.razorpay_payment_id,
      razorpay_signature: answer.razorpay_signature,
    });
    finish(status);
  }

  async function pay() {
    if (free) {
      await api('POST', '/bookings', { seat_ids: seatIds });
      setResult('booked');
      return;
    }
    if (payment) return verify(payment);

    let current = order;
    // Too little time left to pay: end this order and hold the seats again.
    if (current && current.deadline - Date.now() < 30_000) {
      const { status } = await api('DELETE', `/orders/${current.id}`);
      setOrder(null);
      if (finish(status)) return;
      current = null;
    }
    if (!current) {
      const data = await api('POST', '/orders', { seat_ids: seatIds });
      current = { ...data.order, deadline: Date.now() + data.order.pay_seconds * 1000 };
      setOrder(current);
    }

    const answer = await openCheckout({
      order: current,
      secondsLeft: Math.floor((current.deadline - Date.now()) / 1000),
      description: `${event.title}, ${seatNames(seats)}`.slice(0, 250),
      name: user.name,
      email: user.email,
      onFailed: setError,
    });
    if (!answer) {
      setNotice(`Payment not finished. ${heldUntil(current)}`);
      return;
    }
    const paid = { ...answer, orderId: current.id };
    setPayment(paid);
    await verify(paid);
  }

  async function goBack() {
    if (order) {
      const { status } = await api('DELETE', `/orders/${order.id}`);
      setOrder(null);
      if (finish(status)) return;
    }
    onBack();
  }

  if (result) {
    return (
      <>
        <h1>{result === 'booked' ? 'You are booked' : 'Booking failed'}</h1>
        {result === 'booked' ? (
          <p className="message success" role="status">
            {event.title}, {seatNames(seats)}. {!free && `${formatPrice(total)} paid.`}
          </p>
        ) : <ErrorMessage>{REFUND_MESSAGE}</ErrorMessage>}
        <button className="primary" onClick={onShowBookings}>See my bookings</button>
      </>
    );
  }

  let label = free ? 'Confirm booking' : `Pay ${formatPrice(total)}`;
  if (payment) label = 'Check my payment again';
  if (busy) label = 'Please wait…';
  return (
    <>
      <button className="link" disabled={busy || payment !== null} onClick={() => run(goBack)}>← Change seats</button>
      <h1>Confirm your booking</h1>
      <ErrorMessage>{error}</ErrorMessage>
      {payment && error && (
        <p className="message">Your payment went through, so do not pay again. If this keeps failing, look in My bookings in about 15 minutes.</p>
      )}
      {notice && <p className="message notice" role="status">{notice}</p>}
      <div className="card">
        <h2>{event.title}</h2>
        <p className="muted">{event.venue}, {formatDate(event.starts_at)}</p>
        <dl className="summary">
          <dt>Seats</dt><dd>{seats.map((seat) => seat.seat_number).join(', ')}</dd>
          <dt>Price per seat</dt><dd>{formatPrice(event.price_paise)}</dd>
          <dt>Total</dt><dd><strong>{formatPrice(total)}</strong></dd>
        </dl>
      </div>
      <div className="confirm">
        <button className="primary" disabled={busy} onClick={() => run(pay)}>{label}</button>
      </div>
    </>
  );
}
