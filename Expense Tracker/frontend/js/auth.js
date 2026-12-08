const authMessage = document.getElementById('auth-message');

function showAuthMessage(message, isError) {
  authMessage.textContent = message;
  authMessage.className = `alert ${isError ? 'alert-danger' : 'alert-success'}`;
}

async function postAuth(path, payload) {
  const response = await fetch(`/api/auth/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(payload)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Unable to complete your request.');
  return data;
}

const loginForm = document.getElementById('login-form');
if (loginForm) {
  loginForm.addEventListener('submit', async event => {
    event.preventDefault();
    const button = loginForm.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await postAuth('login', Object.fromEntries(new FormData(loginForm)));
      window.location.href = 'dashboard.html';
    } catch (error) {
      showAuthMessage(error.message, true);
    } finally {
      button.disabled = false;
    }
  });
}

const registerForm = document.getElementById('register-form');
if (registerForm) {
  registerForm.addEventListener('submit', async event => {
    event.preventDefault();
    const button = registerForm.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await postAuth('register', Object.fromEntries(new FormData(registerForm)));
      window.location.href = 'dashboard.html';
    } catch (error) {
      showAuthMessage(error.message, true);
    } finally {
      button.disabled = false;
    }
  });
}

const forgotForm = document.getElementById('forgot-form');
if (forgotForm) {
  forgotForm.addEventListener('submit', async event => {
    event.preventDefault();
    const button = forgotForm.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const result = await postAuth('forgot-password', { email: new FormData(forgotForm).get('email') });
      showAuthMessage(result.message, false);
    } catch (error) {
      showAuthMessage(error.message, true);
    } finally {
      button.disabled = false;
    }
  });
}

const resetForm = document.getElementById('reset-form');
if (resetForm) {
  resetForm.addEventListener('submit', async event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(resetForm));
    if (values.password !== values['confirm-password']) {
      showAuthMessage('The passwords do not match.', true);
      return;
    }
    const button = resetForm.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const result = await postAuth('reset-password', { token: new URLSearchParams(location.search).get('token'), password: values.password });
      showAuthMessage(result.message, false);
      resetForm.reset();
    } catch (error) {
      showAuthMessage(error.message, true);
    } finally {
      button.disabled = false;
    }
  });
}
