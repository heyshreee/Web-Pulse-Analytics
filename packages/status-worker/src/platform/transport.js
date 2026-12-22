// All destinations are supplied by the platform operator, never by tenants or HTTP requests.
export function origin(raw) {
  const url = new URL(raw);
  if (
    raw !== url.origin ||
    !(url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === '127.0.0.1'))
  )
    throw Error('Invalid platform origin');
  return url.origin;
}

export function credential(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{32,128}$/.test(token))
    throw Error('Missing platform credential');
  return token;
}

export async function request(url, { token = '', body = undefined, html = false } = {}) {
  const response = await fetch(url, {
    headers: {
      ...(token && { Authorization: 'Bearer ' + credential(token) }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    method: body ? 'POST' : 'GET',
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(4000),
    redirect: 'manual',
    credentials: 'omit',
    cache: 'no-store',
  });
  const status = response.status;
  const type = response.headers.get('content-type')?.split(';')[0];
  if (body || type !== (html ? 'text/html' : 'application/json')) {
    await response.body?.cancel();
    return { status, value: null };
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 512 * 1024) throw Error('Oversized response');
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString();
  if (html) return { status, value: text };
  try {
    return { status, value: JSON.parse(text) };
  } catch {
    return { status, value: null };
  }
}

export async function post(url, token, body) {
  const { status } = await request(url, { token: credential(token), body });
  if (status < 200 || status >= 300) throw Error('Platform delivery failed');
}
