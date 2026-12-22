const form = document.querySelector('#subscription');
if (form instanceof HTMLFormElement) {
  const status = form.querySelector('[role="status"]');
  const button = form.querySelector('button');
  let token,
    action = 'subscribe';
  const consent = /^\/consent\/([a-z0-9][a-z0-9-]{0,62})$/.exec(location.pathname);
  if (consent) {
    form.dataset.slug = consent[1];
    document.getElementById('page-name').textContent = 'Manage status updates for ' + consent[1] + '.';
    const readLink = () => {
      const parts = /^#(verify|unsubscribe)=([A-Za-z0-9_-]{43})$/.exec(location.hash);
      history.replaceState(null, '', location.pathname);
      if (!parts) {
        status.textContent = 'This link is incomplete. Open the original email link.';
        button.hidden = true;
      } else {
        action = parts[1];
        token = parts[2];
        status.textContent = '';
        button.textContent = action === 'verify' ? 'Confirm subscription' : 'Unsubscribe';
        button.hidden = false;
      }
    };
    readLink();
    window.addEventListener('hashchange', readLink);
  }
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    button.disabled = true;
    status.textContent = 'Sending…';
    try {
      const fields = new FormData(form);
      const body =
        action === 'subscribe'
          ? { email: fields.get('email'), updates: fields.has('updates'), maintenance: fields.has('maintenance') }
          : { token };
      const response = await fetch('/consent/' + encodeURIComponent(form.dataset.slug) + '/' + action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        credentials: 'omit',
        redirect: 'error',
      });
      if (response.status !== 202) throw Error();
      form.reset();
      status.textContent =
        action === 'subscribe'
          ? 'Check your inbox for a confirmation link if this address is eligible.'
          : action === 'verify'
            ? 'Confirmation received. If the link expired, request a new email.'
            : 'Unsubscribe request received.';
      if (action !== 'subscribe') button.hidden = true;
    } catch {
      status.textContent = 'Unable to submit this request. Please try again later.';
    } finally {
      button.disabled = false;
    }
  });
}
