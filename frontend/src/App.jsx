import { useEffect, useState } from 'react';
import { loadSession, saveSession } from './api.js';
import { readPaymentReturn } from './checkout.js';
import LoginPage from './LoginPage.jsx';
import EventsPage from './EventsPage.jsx';
import SeatsPage from './SeatsPage.jsx';
import ConfirmPage from './ConfirmPage.jsx';
import MyBookingsPage from './MyBookingsPage.jsx';

// Read once, when the site loads.
const returned = readPaymentReturn();

export default function App() {
  const [session, setSession] = useState(loadSession);
  // An unfinished payment of this user, to continue where they left off.
  const [unfinished, setUnfinished] = useState(
    returned.checkout && returned.checkout.userId === session?.user.id ? returned.checkout : null
  );
  const [paymentResult, setPaymentResult] = useState(returned.result);
  const [notice, setNotice] = useState('');
  const [page, setPage] = useState(returned.result && returned.result !== 'failed' ? 'bookings' : 'events'); // 'events' or 'bookings'
  const [event, setEvent] = useState(unfinished?.event ?? null); // the event whose seats are open
  const [seats, setSeats] = useState(unfinished?.seats ?? []); // the chosen seats
  const [confirming, setConfirming] = useState(unfinished !== null);

  function openEvent(next) {
    setEvent(next);
    setSeats([]);
    setConfirming(false);
    setUnfinished(null);
    setPaymentResult(null);
  }

  function changeSession(next, message = '') {
    saveSession(next);
    setSession(next);
    setNotice(message);
    setPage('events');
    openEvent(null);
  }

  useEffect(() => {
    const expired = () => changeSession(null, 'Your login has expired. Please log in again.');
    window.addEventListener('session-expired', expired);
    return () => window.removeEventListener('session-expired', expired);
  }, []);

  if (!session) return <LoginPage notice={notice} onLogin={(next) => changeSession(next)} />;

  function open(nextPage) {
    setPage(nextPage);
    openEvent(null);
  }

  return (
    <>
      <header className="topbar">
        <strong className="brand">Seat Booking</strong>
        <nav>
          <button className={page === 'events' ? 'tab active' : 'tab'} onClick={() => open('events')}>
            Events
          </button>
          <button className={page === 'bookings' ? 'tab active' : 'tab'} onClick={() => open('bookings')}>
            My bookings
          </button>
        </nav>
        <span className="who">{session.user.name}</span>
        <button className="link" onClick={() => changeSession(null)}>Log out</button>
      </header>
      <main>
        {page === 'bookings' && <MyBookingsPage paymentResult={paymentResult} />}
        {page === 'events' && !event && (
          <EventsPage isAdmin={session.user.role === 'admin'} onOpen={openEvent} />
        )}
        {page === 'events' && event && !confirming && (
          <SeatsPage
            event={event}
            initialSeats={seats}
            onBack={() => openEvent(null)}
            onContinue={(chosen) => { setSeats(chosen); setConfirming(true); }}
          />
        )}
        {page === 'events' && event && confirming && (
          <ConfirmPage
            event={event}
            seats={seats}
            user={session.user}
            initialOrder={unfinished?.order ?? null}
            paymentFailed={paymentResult === 'failed'}
            onBack={() => { setConfirming(false); setUnfinished(null); setPaymentResult(null); }}
            onShowBookings={() => open('bookings')}
          />
        )}
      </main>
    </>
  );
}
