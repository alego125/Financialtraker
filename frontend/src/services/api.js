import axios from 'axios';

let csrfToken = null;
let generation = 0;
export function setCsrfToken(value) {
  if (csrfToken !== (value || null)) generation++;
  csrfToken = value || null;
}

const api = axios.create({
  baseURL: import.meta.env.PROD ? '/api' : (import.meta.env.VITE_API_URL || '/api'),
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use(config => {
  config.sessionGeneration = generation;
  if (csrfToken) config.headers['X-CSRF-Token'] = csrfToken;
  return config;
});

api.interceptors.response.use(res => {
  if (res.config.sessionGeneration !== generation) throw new axios.CanceledError('La sesión cambió');
  const { url } = res.config;
  const rotated = res.data?.csrfToken && res.data.csrfToken !== csrfToken;
  if (res.data?.csrfToken) setCsrfToken(res.data.csrfToken);
  if (url === '/auth/logout' || (rotated && url !== '/auth/me')) {
    window.dispatchEvent(new Event('fintrack:notify-tabs'));
  }
  return res;
}, err => {
  if (err.config && err.config.sessionGeneration !== generation) return Promise.reject(new axios.CanceledError('La sesión cambió'));
  if (err.response?.status === 403 && err.response?.data?.code === 'CSRF_INVALID') {
    setCsrfToken(null);
    window.dispatchEvent(new Event('fintrack:session-changed'));
  }
  if (err.response?.status === 401 && !/\/auth\/(login|register|me)$/.test(err.config?.url || '')) {
    window.dispatchEvent(new Event('fintrack:unauthorized'));
  }
  return Promise.reject(err);
});

export default api;
