import { DatabaseSync } from 'node:sqlite';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { origin, credential } from '../platform/transport.js';
import { validate, diagnose } from './check.js';

const label = (s) => typeof s === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(s);
function fingerprint(config) {
  return createHash('sha256')
    .update(JSON.stringify([config.id, config.regions, config.check]))
    .digest('hex');
}
export function configuration(config) {
  const { id, regions, check, routes } = config;
  if (
    !label(id) ||
    !Array.isArray(regions) ||
    regions.length < 3 ||
    regions.length > 15 ||
    !regions.every(label) ||
    new Set(regions).size !== regions.length ||
    !Array.isArray(routes) ||
    !routes.length ||
    new Set(routes).size !== routes.length ||
    !routes.every((r) => ['chat', 'oncall'].includes(r))
  )
    throw Error('Invalid regions or routes');
  validate(check);
  return config;
}

export async function sample(config, region, network = undefined) {
  configuration(config);
  if (!config.regions.includes(region)) throw Error('Unknown region');
  const slot = Math.floor(Date.now() / 60000);
  const result = await diagnose(config.check, network);
  return { id: config.id, revision: fingerprint(config), slot, region, ...result };
}

// Each sampler gets only its own key. The collector verifies the identity
// before recording any vote, including reports carried over shared storage.
export function signReport(report, key) {
  if (typeof key !== 'string' || !/^[a-f0-9]{64}$/.test(key)) throw Error('Invalid regional credential');
  return createHmac('sha256', Buffer.from(key, 'hex')).update(JSON.stringify(report)).digest('hex');
}
export function verifyReport(config, packet, keys) {
  const { report, signature } = packet;
  if (
    !config.regions.includes(report?.region) ||
    !Object.hasOwn(keys, report.region) ||
    typeof signature !== 'string' ||
    !/^[a-f0-9]{64}$/.test(signature) ||
    !timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(signReport(report, keys[report.region]), 'hex'))
  )
    throw Error('Untrusted report');
  return report;
}

export function openJournal(path) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS readings(revision TEXT,slot INTEGER,region TEXT,state TEXT,PRIMARY KEY(revision,slot,region));
    CREATE TABLE IF NOT EXISTS latest(revision TEXT PRIMARY KEY,slot INTEGER,state TEXT);
    CREATE TABLE IF NOT EXISTS alerts(id TEXT PRIMARY KEY,service TEXT,slot INTEGER,state TEXT,route TEXT,delivery TEXT,attempts INTEGER DEFAULT 0, due INTEGER DEFAULT 0);`);
  return db;
}

function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const value = fn();
    db.exec('COMMIT');
    return value;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// Operator-authenticated file transport. Store only normalized votes.
export function record(db, config, report, now = Date.now()) {
  configuration(config);
  const { id, region, state, slot, revision } = report;
  const current = Math.floor(now / 60000);
  if (
    id !== config.id ||
    revision !== fingerprint(config) ||
    !config.regions.includes(region) ||
    !['up', 'down', 'gap'].includes(state) ||
    ![current, current - 1].includes(slot)
  )
    throw Error('Rejected observation');
  return transaction(db, () => {
    const prev = db.prepare('SELECT * FROM latest WHERE revision=?').get(revision);
    if (prev && slot < prev.slot) throw Error('Out of order');
    db.prepare('DELETE FROM readings WHERE slot<?').run(current - 1);
    db.prepare('INSERT OR IGNORE INTO readings VALUES(?,?,?,?)').run(revision, slot, region, state);
    const rows = db
      .prepare('SELECT state, count(*) n FROM readings WHERE revision=? AND slot=? GROUP BY state')
      .all(revision, slot);
    const majority = rows.find((r) => r.state !== 'gap' && r.n > config.regions.length / 2)?.state;
    const known = prev?.state ?? 'gap';
    db.prepare('INSERT OR REPLACE INTO latest VALUES(?,?,?)').run(revision, slot, majority ?? known);
    if (majority && majority !== known && (majority === 'down' || known === 'down')) {
      for (const route of config.routes) {
        db.prepare("INSERT INTO alerts(id,service,slot,state,route,delivery) VALUES(?,?,?,?,?,'pending')").run(
          randomUUID(),
          id,
          slot,
          majority,
          route,
        );
      }
    }
    return majority ?? 'gap';
  });
}

export async function deliver(db, env, now = Date.now()) {
  const jobs = db
    .prepare(
      `SELECT * FROM alerts a WHERE delivery='pending' AND due<=?
    AND NOT EXISTS(SELECT 1 FROM alerts b WHERE b.service=a.service AND b.route=a.route AND b.slot<a.slot AND b.delivery='pending')
    ORDER BY slot,id LIMIT 50`,
    )
    .all(now);
  for (const job of jobs) {
    const prefix = 'WP_DIAGNOSTIC_' + job.route.toUpperCase();
    const sink = origin(env[prefix + '_ORIGIN']);
    const token = credential(env[prefix + '_TOKEN']);
    // Persist uncertainty before transmission. Crash recovery never blindly resends.
    const claimed = db
      .prepare(
        "UPDATE alerts SET delivery='review',attempts=attempts+1 WHERE id=? AND delivery='pending' AND due<=?",
      )
      .run(job.id, now);
    if (!claimed.changes) continue;
    const event = { id: job.id, service: job.service, slot: job.slot, state: job.state };
    const body =
      job.route === 'chat'
        ? { ...event, text: job.service + ' is ' + job.state }
        : { ...event, action: job.state === 'down' ? 'trigger' : 'resolve', dedup_key: job.service };
    try {
      const response = await fetch(sink + '/' + job.route, {
        method: 'POST',
        signal: AbortSignal.timeout(5000),
        redirect: 'error',
        credentials: 'omit',
        headers: {
          Authorization: 'Bearer ' + token,
          'Idempotency-Key': job.id,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });
      await response.body?.cancel();
      const result = response.ok
        ? 'sent'
        : response.status === 429 && response.headers.get('x-delivery-accepted') === 'false'
          ? job.attempts < 3
            ? 'pending'
            : 'failed'
          : 'review';
      db.prepare('UPDATE alerts SET delivery=?,due=? WHERE id=?').run(
        result,
        now + 30000 * 2 ** job.attempts,
        job.id,
      );
    } catch {
      /* Preserve review state. Provider may already have accepted the event. */
    }
  }
}
