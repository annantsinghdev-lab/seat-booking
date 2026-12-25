import { useEffect, useState } from 'react';
import { loadSession, saveSession } from './api.js';
import LoginPage from './LoginPage.jsx';
import EventsPage from './EventsPage.jsx';
import SeatsPage from './SeatsPage.jsx';
import MyBookingsPage from './MyBookingsPage.jsx';

export default function App() {
  const [session, setSession] = useState(loadSession);
  const [notice, setNotice] = useState('');
  const [page, setPage] = useState('events'); // 'events' or 'bookings'
  const [event, setEvent] = useState(null); // the event whose seats are open

  function changeSession(next, message = '') {
    saveSession(next);
    setSession(next);
    setNotice(message);
    setPage('events');
    setEvent(null);
  }

  useEffect(() => {
    const expired = () => changeSession(null, 'Your login has expired. Please log in again.');
    window.addEventListener('session-expired', expired);
    return () => window.removeEventListener('session-expired', expired);
  }, []);

  if (!session) return <LoginPage notice={notice} onLogin={(next) => changeSession(next)} />;

  function open(nextPage) {
    setPage(nextPage);
    setEvent(null);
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
        {page === 'bookings' && <MyBookingsPage />}
        {page === 'events' && !event && (
          <EventsPage isAdmin={session.user.role === 'admin'} onOpen={setEvent} />
        )}
        {page === 'events' && event && <SeatsPage event={event} onBack={() => setEvent(null)} />}
      </main>
    </>
  );
}
