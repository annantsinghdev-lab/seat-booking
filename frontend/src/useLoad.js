import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';

// Loads data from the API and tracks the loading and error states.
export function useLoad(path) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    latest.current += 1;
    const request = latest.current;
    setState((old) => ({ ...old, error: '', loading: true }));
    let next;
    try {
      next = { data: await api('GET', path), error: '', loading: false };
    } catch (err) {
      next = { data: null, error: err.message, loading: false };
    }
    // Ignore an old answer if a newer request has started.
    if (request === latest.current) setState(next);
  }, [path]);

  useEffect(() => {
    reload();
    return () => {
      latest.current += 1;
    };
  }, [reload]);

  return { ...state, reload };
}
