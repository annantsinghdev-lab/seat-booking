// All calls to the backend go through this file.
const SESSION_KEY = 'seat-booking-session';

// The session is { token, user }. It is kept so a page refresh stays logged in.
export function loadSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY));
  } catch {
    return null;
  }
}

export function saveSession(session) {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
}

// Returns the JSON answer, or throws an Error with a message we can show.
export async function api(method, path, body) {
  const headers = {};
  const session = loadSession();
  if (session) headers.Authorization = `Bearer ${session.token}`;
  if (body) headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: body && JSON.stringify(body) });
  } catch {
    throw new Error('Cannot reach the server. Check your connection and try again.');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // A 401 while logged in means the token expired, so tell App to log out.
    if (res.status === 401 && session) window.dispatchEvent(new Event('session-expired'));
    const error = new Error(data.error || 'The server had a problem. Please try again.');
    error.status = res.status;
    throw error;
  }
  return data;
}
