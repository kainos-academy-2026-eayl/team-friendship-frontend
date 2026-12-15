(() => {
  const fragment = window.location.hash;
  const query = new URLSearchParams(window.location.search);
  const hasLegacyCredentials = query.has('email') || query.has('token');

  if (!fragment && !hasLegacyCredentials) return;

  const credentials = new URLSearchParams(fragment.slice(1));
  query.delete('email');
  query.delete('token');
  const remainingQuery = query.toString();
  window.history.replaceState(
    window.history.state,
    '',
    `${window.location.pathname}${remainingQuery ? `?${remainingQuery}` : ''}`,
  );

  if (!fragment) return;

  document.addEventListener('DOMContentLoaded', () => {
    const email = credentials.get('email');
    const token = credentials.get('token');
    if (!email || !token) {
      document.getElementById('reset-email').value = '';
      document.querySelector('#reset-password-form input[name="token"]').value =
        '';
      document.getElementById('status').textContent =
        'This reset link is invalid or has expired. Request a new one.';
      return;
    }

    document.getElementById('reset-email').value = email;
    document.querySelector('#reset-password-form input[name="token"]').value =
      token;
  });
})();
