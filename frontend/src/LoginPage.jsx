import { useState } from 'react';
import { api } from './api.js';
import { ErrorMessage, Field } from './shared.jsx';

export default function LoginPage({ notice, onLogin }) {
  const [registering, setRegistering] = useState(false);
  const [error, setError] = useState(notice);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const { name, email, password } = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError('');
    try {
      if (registering) await api('POST', '/auth/register', { name, email, password });
      onLogin(await api('POST', '/auth/login', { email, password }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  function switchForm() {
    setRegistering(!registering);
    setError('');
  }

  const action = registering ? 'Create account' : 'Log in';
  return (
    <main className="login">
      <h1>Seat Booking</h1>
      <form className="card" onSubmit={submit}>
        <h2>{action}</h2>
        <ErrorMessage>{error}</ErrorMessage>
        {registering && <Field label="Name" name="name" maxLength={100} autoComplete="name" />}
        <Field label="Email" name="email" type="email" autoComplete="email" />
        <Field
          label={registering ? 'Password (at least 8 characters)' : 'Password'}
          name="password"
          type="password"
          minLength={registering ? 8 : undefined}
          autoComplete={registering ? 'new-password' : 'current-password'}
        />
        <button className="primary" disabled={busy}>{busy ? 'Please wait…' : action}</button>
      </form>
      <button className="link" onClick={switchForm} disabled={busy}>
        {registering ? 'I already have an account' : 'I need an account'}
      </button>
    </main>
  );
}
