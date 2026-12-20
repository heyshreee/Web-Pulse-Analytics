import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import bcrypt from 'bcryptjs';
import { startLocalDatabase } from './acceptance/local-database.mjs';

const db = await startLocalDatabase();
const cloud = process.env.EDITION?.toLowerCase() === 'cloud';
let server;
try {
  Object.assign(process.env, {
    CLOUD_MODE: String(cloud), BILLING_HOLD: 'true', BILLING_ENABLED: 'false',
    SUPABASE_URL: 'http://127.0.0.1:' + db.proxyPort, SUPABASE_SERVICE_KEY: db.serviceRoleJwt,
    JWT_SECRET: db.appJwtSecret, FRONTEND_URL: 'http://localhost:5173', BACKEND_URL: 'http://localhost:3000',
  });
  const { default: createApp } = await import('../packages/server/src/app.js');
  server = createServer(createApp()).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  const password = randomBytes(24).toString('base64url');
  const email = 'operator@example.test';
  const hash = await bcrypt.hash(password, 10);
  const { rows: [user] } = await db.dbPool.query(
    "INSERT INTO public.users(email,name,password_hash,role,is_verified) VALUES ($1,'Operator',$2,'admin',true) RETURNING id",
    [email, hash],
  );
  const response = await fetch(origin + '/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(response.status, 200);
  const { token } = await response.json();
  assert.ok(token);
  const headers = { Authorization: 'Bearer ' + token };
  const read = async (route) => {
    const res = await fetch(origin + route, { headers });
    assert.equal(res.status, 200, route);
    return res.json();
  };
  assert.equal((await read('/meta')).billingEnabled, false);
  assert.equal((await read('/auth/session')).authenticated, true);
  assert.equal((await read('/auth/me')).id, user.id);
  const org = async (method, path, body, status, session = token) => {
    const res = await fetch(origin + '/organizations' + path, {
      method, headers: { Authorization: 'Bearer ' + session, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, status, method + ' organization endpoint');
    return res.json();
  };
  if (!cloud) {
    await org('GET', '', undefined, 403);
  } else {
    await org('POST', '', { name: 'Team', role: 'owner' }, 400);
    const team = await org('POST', '', { name: 'Team' }, 201);
    const path = '/' + team.id;
    const invitee = 'member@example.test';
    const { rows: [member] } = await db.dbPool.query(
      "INSERT INTO users(email,name,password_hash,is_verified) VALUES ($1,'Member',$2,true) RETURNING id",
      [invitee, hash],
    );
    const login = await fetch(origin + '/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ email: invitee, password }),
    });
    assert.equal(login.status, 200);
    const guest = (await login.json()).token;
    assert.ok(guest);
    assert.deepEqual(await org('GET', '', undefined, 200, guest), []);
    await org('POST', path + '/members', { email: invitee, role: 'viewer' }, 200);
    const membership = path + '/members/' + member.id;
    const [pending] = await org('GET', '', undefined, 200, guest);
    assert.equal(pending.status, 'pending');
    assert.equal(pending.members.length, 1);
    await org('PATCH', membership, { status: 'active' }, 403);
    await org('PATCH', membership, { status: 'active' }, 200, guest);
    await org('PATCH', path, { name: 'Denied' }, 403, guest);
    await org('PATCH', membership, { role: 'admin' }, 200);
    assert.equal((await org('GET', '', undefined, 200, guest))[0].role, 'admin');
    await org('DELETE', membership, undefined, 200);
    assert.deepEqual(await org('GET', '', undefined, 200, guest), []);
    await org('DELETE', path, undefined, 200);
    assert.deepEqual(await read('/organizations'), []);
  }
  console.log('PASS organization access and edition checks');
  assert.equal((await read('/usage')).instance, undefined);
  assert.deepEqual((await read('/usage?instance=1')).instance, cloud ? undefined : { accounts: 1, projects: 0 });
  await db.dbPool.query("UPDATE users SET role='user' WHERE id=$1", [user.id]);
  assert.equal((await read('/usage?instance=1')).instance, undefined);
  await db.dbPool.query('ALTER TABLE users DROP COLUMN role');
  assert.equal((await read('/auth/me')).id, user.id);
  assert.equal((await read('/usage?instance=1')).instance, undefined);
  await db.dbPool.query('UPDATE users SET password_hash=$1 WHERE id=$2', [await bcrypt.hash(randomBytes(20).toString('hex'), 10), user.id]);
  assert.equal((await fetch(origin + '/auth/me', { headers })).status, 401);
  console.log('PASS', cloud ? 'cloud' : 'community', 'authentication, operator isolation, legacy role, password revocation');
} finally {
  if (server) await new Promise(resolve => server.close(resolve));
  await db.close();
}
