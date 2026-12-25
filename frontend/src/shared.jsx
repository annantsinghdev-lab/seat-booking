// Small pieces used on several pages.
export function ErrorMessage({ children }) {
  return children ? <p className="message error" role="alert">{children}</p> : null;
}

export function Loading() {
  return <p className="loading" role="status">Loading…</p>;
}

export function LoadError({ message, onRetry }) {
  return (
    <div className="message error" role="alert">
      {message} <button className="link" onClick={onRetry}>Try again</button>
    </div>
  );
}

export function Field({ label, ...input }) {
  return (
    <label className="field">
      {label}
      <input required {...input} />
    </label>
  );
}

export function formatDate(value) {
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
