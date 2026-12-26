import { useEffect, useState } from 'react';
import api from '../services/api';
export default function useYears() {
  const now = new Date().getFullYear();
  const [{ first, year }, set] = useState({ first: now - 5, year: now });
  useEffect(() => {
    api
      .get('/dashboard/years')
      .then((r) => set(r.data))
      .catch(() => {});
  }, []);
  return Array.from({ length: year - first + 4 }, (_, i) => String(year + 3 - i));
}
