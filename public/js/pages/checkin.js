const form = document.querySelector('#checkin-form');
const status = document.querySelector('#checkin-status');
const loginForm = document.querySelector('#staff-login');
const staffStatus = document.querySelector('#staff-status');
let staffToken;

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  staffStatus.textContent = 'Signing in…';
  const credentials = Object.fromEntries(new FormData(loginForm));
  try {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(credentials),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error?.message ?? 'Sign-in failed');
    if (result.user?.role !== 'staff') throw new Error('Only staff accounts can check in tickets.');
    staffToken = result.token;
    loginForm.hidden = true;
    form.hidden = false;
    staffStatus.textContent = `Signed in as ${result.user.name}.`;
  } catch (error) {
    staffStatus.textContent = error.message;
  }
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  status.textContent = 'Checking ticket…';

  const formData = new FormData(form);
  try {
    const response = await fetch('/api/checkin', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${staffToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        eventId: formData.get('eventId'),
        token: formData.get('token'),
      }),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error?.message ?? 'Check-in failed');
    status.textContent = `Admit ${body.reference}. Checked in at ${new Date(body.checkedInAt).toLocaleString()}.`;
    form.elements.token.value = '';
  } catch (error) {
    status.textContent = error.message;
  }
});
