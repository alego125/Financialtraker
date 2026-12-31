// The sandbox has no authentication provider, API client or production styles.
if (/^\/demo\/?$/.test(location.pathname)) {
  document.documentElement.removeAttribute('data-fintrack-theme');
  import('./demo/main.jsx');
} else {
  import('./application.jsx');
}
