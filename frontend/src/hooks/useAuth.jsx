import { createContext, useContext, useState, useEffect } from 'react';
import api, { setCsrfToken } from '../services/api';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState('');
  const clear = () => { setUser(null); setCsrfToken(null); };

  useEffect(() => {
    try { localStorage.removeItem('token'); localStorage.removeItem('user'); }
    catch { /* Cookies are independent of local storage. */ }
    const abort = new AbortController();
    api.get('/auth/me', { signal: abort.signal, timeout: 15000 }).then(({ data }) => {
      if (abort.signal.aborted) return;
      if (!data?.id || !data.csrfToken) throw new Error();
      const { csrfToken, ...profile } = data;
      setUser(profile);
    }).catch(err => {
      if (!abort.signal.aborted && err.response?.status !== 401) {
        setSessionError('No se pudo comprobar la sesión. Recargá para volver a intentar.');
      }
    }).finally(() => { if (!abort.signal.aborted) setLoading(false); });

    // Do not persist account information or credentials in inter-tab messages.
    const changed = () => {
      abort.abort();
      clear();
      setLoading(false);
      setSessionError('La sesión cambió en otra pestaña. Recargá la página para continuar.');
    };
    let channel;
    try {
      channel = new BroadcastChannel('fintrack-session');
      channel.onmessage = changed;
    } catch { /* A mismatched session is also rejected by the API. */ }
    const notify = () => channel?.postMessage('changed');
    const restored = event => { if (event.persisted) window.location.reload(); };
    window.addEventListener('pageshow', restored);
    window.addEventListener('fintrack:notify-tabs', notify);
    window.addEventListener('fintrack:session-changed', changed);
    window.addEventListener('fintrack:unauthorized', clear);
    return () => {
      abort.abort();
      channel?.close();
      window.removeEventListener('pageshow', restored);
      window.removeEventListener('fintrack:notify-tabs', notify);
      window.removeEventListener('fintrack:unauthorized', clear);
      window.removeEventListener('fintrack:session-changed', changed);
    };
  }, []);

  const enter = async (url, body) => {
    const { data } = await api.post(url, body);
    if (!data?.user?.id || !data.csrfToken) throw new Error('Respuesta de sesión inválida');
    setSessionError('');
    setUser(data.user);
    return data;
  };
  const login = (email, password) => enter('/auth/login', { email, password });
  const register = (name, email, password) => enter('/auth/register', { name, email, password });
  const logout = async () => { await api.post('/auth/logout'); clear(); };
  return <AuthContext.Provider value={{ user, loading, sessionError, login, register, logout, updateUser: setUser }}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
