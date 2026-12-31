import { useState } from 'react';

export default function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const toggle = () => {
    document.documentElement.classList.toggle('dark', !dark);
    try { localStorage.setItem('ft-theme', dark ? 'light' : 'dark'); }
    catch { /* Private file viewers can disable local storage. */ }
    setDark(!dark);
  };
  return [dark, toggle];
}
