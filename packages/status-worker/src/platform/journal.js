import { DatabaseSync } from 'node:sqlite';
import { createPrivateKey, sign, randomUUID } from 'node:crypto';
import { renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { names } from './observer.js';

const levels = ['degraded', 'partial_outage', 'major_outage'];
const iso = (ms) => new Date(ms).toISOString();
const day = 86400000;
export class Invalid extends Error {}
function requireValid(ok) {
  if (!ok) throw new Invalid('Invalid command');
}
function text(value, limit = 500) {
  requireValid(typeof value === 'string' && value.trim() && value.length <= limit && !/[\p{Cc}]/u.test(value));
  return value.trim();
}
function components(ids) {
  requireValid(
    Array.isArray(ids) &&
      ids.length &&
      new Set(ids).size === ids.length &&
      ids.every((id) => typeof id === 'string' && Object.hasOwn(names, id)),
  );
  return ids;
}
function windowActive(window, now) {
  return Date.parse(window.starts_at) <= now && now < Date.parse(window.ends_at);
}
function observe(state, input, now, notify) {
  const { observedAt, checks } = input;
  requireValid(
    Number.isSafeInteger(observedAt) &&
      observedAt > state.observedAt &&
      observedAt <= now + 5000 &&
      now - observedAt <= 30000 &&
      checks &&
      // During a rolling update, ignore the old observer's extra Beta result.
      Object.keys(checks).every((id) => id === 'v2' || Object.hasOwn(names, id)) &&
      Object.keys(names).every((id) => Object.hasOwn(checks, id)),
  );
  const date = iso(observedAt).slice(0, 10);
  let totals = state.history.find((row) => row.date === date);
  if (!totals) {
    totals = { date, completed: 0, successes: 0, adjusted_completed: 0, adjusted_successes: 0, missing: 0 };
    state.history.push(totals);
  }
  for (const [id, name] of Object.entries(names)) {
    const status = checks[id];
    requireValid(['operational', 'unknown', ...levels].includes(status));
    const previous = state.components.find((c) => c.id === id);
    const active = state.incidents.find((i) => i.automatic && !i.resolved_at && i.component_ids.includes(id));
    if (status === 'unknown') {
      totals.missing++;
    } else {
      const success = Number(status === 'operational');
      totals.completed++;
      totals.successes += success;
      if (!state.maintenance.some((m) => windowActive(m, observedAt) && m.component_ids.includes(id))) {
        totals.adjusted_completed++;
        totals.adjusted_successes += success;
      }
      if (!success && !active) {
        state.incidents.unshift({
          id: randomUUID(),
          automatic: true,
          title: name + ' service disruption',
          state: 'investigating',
          severity: status,
          component_ids: [id],
          started_at: iso(observedAt),
          updates: [],
        });
      } else if (active && success) {
        active.resolved_at = iso(observedAt);
        active.state = 'resolved';
      } else if (active) active.severity = status;
    }
    if (status !== previous.status && (state.observedAt || status !== 'operational')) notify(id, status);
    previous.status = status;
  }
  state.observedAt = observedAt;
}

function operate(state, input, now, notify) {
  const { action, id } = input;
  const incident = state.incidents.find((i) => i.id === id && !i.resolved_at);
  const at = iso(now);
  switch (action) {
    case 'open': {
      requireValid(levels.includes(input.severity));
      const key = randomUUID();
      state.incidents.unshift({
        id: key,
        title: text(input.title, 100),
        component_ids: components(input.components),
        state: 'investigating',
        severity: input.severity,
        started_at: at,
        updates: [],
      });
      notify('platform', input.severity);
      return key;
    }
    case 'update':
    case 'resolve':
      requireValid(incident);
      incident.updates.push({ message: text(input.message), created_at: at });
      incident.updates = incident.updates.slice(-40);
      if (action === 'resolve') {
        requireValid(!incident.automatic);
        incident.resolved_at = at;
        incident.state = 'resolved';
        notify('platform', 'incident_resolved');
      }
      break;
    case 'override':
      requireValid(
        levels.includes(input.status) &&
          Number.isSafeInteger(input.until) &&
          now < input.until &&
          input.until <= now + day,
      );
      state.override = { status: input.status, until: input.until };
      notify('platform', input.status);
      break;
    case 'clear':
      requireValid(state.override);
      state.override = null;
      break;
    case 'schedule': {
      const { start, end } = input;
      requireValid(
        Number.isSafeInteger(start) &&
          Number.isSafeInteger(end) &&
          start >= now - 60000 &&
          start <= now + 90 * day &&
          end > now &&
          end > start &&
          end - start <= 7 * day,
      );
      const key = randomUUID();
      state.maintenance.unshift({
        id: key,
        title: text(input.title, 100),
        component_ids: components(input.components),
        starts_at: iso(start),
        ends_at: iso(end),
      });
      return key;
    }
    case 'cancel': {
      const m = state.maintenance.find((m) => m.id === id);
      requireValid(m && Date.parse(m.ends_at) > now);
      if (Date.parse(m.starts_at) >= now) state.maintenance.splice(state.maintenance.indexOf(m), 1);
      else m.ends_at = at;
      break;
    }
    default:
      throw new Invalid();
  }
  return id;
}

// Single private writer. The journal, projection, and retry queue commit together.
// Only the signed public projection is copied to the read-only origin.
export function journal({ file, snapshot, privateKey }) {
  const key = createPrivateKey(privateKey);
  if (
    key.asymmetricKeyType !== 'ed25519' ||
    !file ||
    !snapshot ||
    file === ':memory:' ||
    [resolve(snapshot), resolve(snapshot + '.next')].includes(resolve(file))
  )
    throw Error('Invalid publication settings');
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS journal (revision INTEGER PRIMARY KEY, at INTEGER, actor TEXT, entry TEXT);
    CREATE TABLE IF NOT EXISTS current (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT);
    CREATE TABLE IF NOT EXISTS alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, value TEXT);
  `);
  function read() {
    const row = db.prepare('SELECT value FROM current WHERE id=1').get();
    return row
      ? JSON.parse(String(row.value))
      : {
          revision: 0,
          observedAt: 0,
          override: null,
          components: Object.entries(names).map(([id, name]) => ({ id, name, status: 'unknown' })),
          history: [],
          incidents: [],
          maintenance: [],
        };
  }
  let pending = false;
  function publish(value) {
    pending = true;
    const signature = sign(null, Buffer.from(value), key).toString('base64');
    writeFileSync(snapshot + '.next', JSON.stringify({ value, signature }), { mode: 0o640 });
    renameSync(snapshot + '.next', snapshot);
    pending = false;
  }
  function republish() {
    publish(JSON.stringify(read()));
  }
  republish();
  function write(actor, input, now = Date.now()) {
    db.exec('BEGIN IMMEDIATE');
    let value, result;
    try {
      const state = read();
      requireValid(input && typeof input === 'object' && !Array.isArray(input));
      const notify = (component, status) =>
        db
          .prepare('INSERT INTO alerts(value) VALUES (?)')
          .run(JSON.stringify({ component, status, at: iso(now), revision: state.revision + 1 }));
      if (actor === 'observer') observe(state, input, now, notify);
      else {
        requireValid(input.revision === state.revision);
        text(input.reason);
        result = operate(state, input, now, notify);
      }
      state.revision++;
      state.history = state.history.slice(-90);
      state.maintenance = state.maintenance.filter((m) => Date.parse(m.ends_at) > now - 90 * day);
      const open = state.incidents.filter((i) => !i.resolved_at);
      const resolved = state.incidents
        .filter((i) => i.resolved_at && Date.parse(i.resolved_at) > now - 90 * day)
        .sort((a, b) => Date.parse(b.resolved_at) - Date.parse(a.resolved_at));
      state.incidents = open;
      // Reserve room for automated outages and future daily buckets even under heavy operator activity.
      if (actor !== 'observer') requireValid(Buffer.byteLength(JSON.stringify(state)) < 400000);
      state.incidents = [...open, ...resolved.slice(0, 50)];
      value = JSON.stringify(state);
      while (Buffer.byteLength(value) > 440000 && state.incidents.length > open.length) {
        state.incidents.pop();
        value = JSON.stringify(state);
      }
      requireValid(Buffer.byteLength(value) < 450000);
      db.prepare('INSERT INTO journal VALUES (?,?,?,?)').run(
        state.revision,
        now,
        actor,
        JSON.stringify({ input, result }),
      );
      db.prepare('INSERT OR REPLACE INTO current VALUES(1,?)').run(value);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    publish(value);
    return { revision: read().revision, id: result };
  }
  async function flush(deliver) {
    for (const row of db.prepare("SELECT * FROM alerts WHERE json_extract(value, '$.component') IS NOT 'v2' ORDER BY id LIMIT 32").all()) {
      await deliver({ id: row.id, ...JSON.parse(String(row.value)) });
      db.prepare('DELETE FROM alerts WHERE id=?').run(row.id);
    }
  }
  function retryPublication() {
    if (pending) republish();
  }
  return { write, read, retryPublication, flush, close: () => db.close() };
}
