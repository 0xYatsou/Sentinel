import { useEffect, useState } from 'react';

export type ServiceState = 'checking' | 'online' | 'offline';

/** Interroge le Worker local (/api/health) toutes les 30 s. */
export function useServiceHealth(): ServiceState {
  const [state, setState] = useState<ServiceState>('checking');
  useEffect(() => {
    const controller = new AbortController();
    const check = async () => {
      try {
        const res = await fetch('/api/health', { signal: controller.signal, cache: 'no-store' });
        setState(res.ok ? 'online' : 'offline');
      } catch (err) {
        if (!controller.signal.aborted) setState('offline');
        void err;
      }
    };
    void check();
    const id = setInterval(() => void check(), 30_000);
    return () => {
      controller.abort();
      clearInterval(id);
    };
  }, []);
  return state;
}
