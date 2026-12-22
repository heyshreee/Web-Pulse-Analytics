import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { observe } from './observer.js';
import { control, heartbeat } from './control.js';
import { journal } from './journal.js';
import { origin, credential, post } from './transport.js';

async function repeat(task, interval) {
  for (;;) {
    try {
      await task();
    } catch {
      console.error('Platform cycle failed');
    }
    await sleep(interval);
  }
}
async function run(mode, e) {
  if (mode === 'observe') {
    const config = {
      marketing: e.WP_MARKETING_ORIGIN,
      v1: e.WP_V1_ORIGIN,
      v2: e.WP_V2_ORIGIN,
      api: e.WP_API_ORIGIN,
      token: credential(e.WP_PLATFORM_DIAGNOSTIC_TOKEN),
      sink: e.WP_PROBE_FILE,
    };
    const url = origin(e.WP_CONTROL_ORIGIN) + '/observations';
    const observer = credential(e.WP_OBSERVER_TOKEN);
    if (!config.sink || observer === config.token) throw Error();
    return repeat(async () => post(url, observer, await observe(config)), 60000);
  }
  const alertUrl = origin(e.WP_ALERT_ORIGIN) + '/alerts';
  const alertToken = credential(e.WP_ALERT_TOKEN);
  const deliver = (body) => post(alertUrl, alertToken, body);
  if (mode === 'watch') return repeat(heartbeat(e.WP_STATUS_SITE_ORIGIN, deliver), 30000);
  if (mode === 'control') {
    const store = journal({
      file: e.WP_JOURNAL_FILE,
      snapshot: e.WP_SNAPSHOT_FILE,
      privateKey: readFileSync(e.WP_SIGNING_KEY_FILE),
    });
    const operators = JSON.parse(e.WP_OPERATORS);
    const observer = e.WP_OBSERVER_TOKEN;
    if ([observer, ...Object.values(operators)].includes(alertToken)) throw Error();
    const server = control({ store, observer, operators });
    server.listen(Number(e.WP_CONTROL_PORT || 5181), '127.0.0.1');
    // A committed operator message must still reach the origin if the feed stops.
    void repeat(store.retryPublication, 5000);
    return repeat(() => store.flush(deliver), 5000);
  }
  throw Error();
}

if (import.meta.main)
  run(process.argv[2], process.env).catch(() => {
    console.error('Platform startup failed');
    process.exitCode = 1;
  });
