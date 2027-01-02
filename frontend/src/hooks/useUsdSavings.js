import { useEffect, useState } from 'react';
import api from '../services/api';

export default function useUsdSavings(enabled, partnershipId) {
  const [snapshot, setSnapshot] = useState(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    setSnapshot(null);
    if (!enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    let pending = false;
    async function load() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const { data } = await api.get('/planning/usd-savings', {
          params: { partnershipId }, signal, timeout: 12000,
        });
        if (!Number.isFinite(data.total) || data.partnershipId !== partnershipId) throw new Error();
        if (!signal.aborted) setSnapshot(data);
      } catch {
        if (!signal.aborted) setSnapshot({ partnershipId, error: true });
      } finally { pending = false; }
    }
    load();
    const timer = setInterval(load, 60000);
    document.addEventListener('visibilitychange', load);
    window.addEventListener('focus', load);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('focus', load);
    };
  }, [enabled, partnershipId, revision]);

  const current = enabled && snapshot?.partnershipId === partnershipId ? snapshot : null;
  return { ...current, retry: () => setRevision(n => n + 1) };
}
