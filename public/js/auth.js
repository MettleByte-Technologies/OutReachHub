document.addEventListener('DOMContentLoaded', () => {
  // If user is already authenticated, redirect to home
  if (window.Auth && typeof window.Auth.checkAuth === 'function') {
    window.Auth.checkAuth();
  }

  const loginForm = document.getElementById('login-form');
  const alertEl = document.getElementById('auth-alert');
  const submitBtn = document.getElementById('submit-btn');

  const params = new URLSearchParams(window.location.search);
  const targetRedirect = params.get('redirect') || '/onboarding.html';

  function showAlert(msg, type = 'error') {
    if (!alertEl) return;
    alertEl.textContent = msg;
    alertEl.className = `auth-alert ${type}`;
  }

  function clearAlert() {
    if (!alertEl) return;
    alertEl.textContent = '';
    alertEl.className = 'auth-alert';
  }

  if (loginForm) {
    loginForm.addEventListener('submit', async event => {
      event.preventDefault();
      clearAlert();

      const email = document.getElementById('email').value.trim();
      const password = document.getElementById('password').value;

      if (!email || !password) {
        return showAlert('Please enter both email and password.');
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Logging in…';

      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Login failed');
        }

        if (data.user) {
          localStorage.setItem('auth_user', JSON.stringify(data.user));
        }
        if (data.token) {
          localStorage.setItem('auth_token', data.token);
        }

        const finalRedirect = targetRedirect;

        showAlert('Logged in successfully! Redirecting…', 'success');
        setTimeout(() => {
          window.location.replace(finalRedirect);
        }, 350);
      } catch (err) {
        showAlert(err.message, 'error');
        submitBtn.disabled = false;
        submitBtn.textContent = 'Log in';
      }
    });
  }
});
