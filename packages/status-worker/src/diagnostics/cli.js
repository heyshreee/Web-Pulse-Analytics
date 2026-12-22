import { readFileSync, statSync } from 'node:fs';
import { configuration, deliver, openJournal, record, sample, signReport, verifyReport } from './regions.js';
function read(path) {
  if (!statSync(path).isFile() || statSync(path).size > 8192) throw Error();
  return JSON.parse(readFileSync(path, 'utf8'));
}
async function run(env, args) {
  if (env.WP_STATUS_DIAGNOSTICS !== 'true') throw Error();
  process.umask(0o077);
  const [action, file, ...files] = args;
  if (action === 'sample') {
    const report = await sample(configuration(read(file)), env.WP_DIAGNOSTIC_REGION);
    console.log(JSON.stringify({ report, signature: signReport(report, env.WP_DIAGNOSTIC_KEY) }));
    return;
  }
  if (!['collect', 'deliver'].includes(action) || !env.WP_DIAGNOSTIC_DB || env.WP_DIAGNOSTIC_DB === ':memory:')
    throw Error();
  const db = openJournal(env.WP_DIAGNOSTIC_DB);
  try {
    if (action === 'deliver') return await deliver(db, env);
    if (!files.length || files.length > 15) throw Error();
    const config = configuration(read(file));
    const keys = read(env.WP_DIAGNOSTIC_KEYS_FILE);
    const assigned = config.regions.map((region) => keys[region]);
    if (
      new Set(assigned).size !== assigned.length ||
      assigned.some((key) => typeof key !== 'string' || !/^[a-f0-9]{64}$/.test(key))
    )
      throw Error();
    const reports = files.map((path) => verifyReport(config, read(path), keys)).sort((a, b) => a.slot - b.slot);
    let state;
    for (const report of reports) state = record(db, config, report);
    console.log(JSON.stringify({ service: config.id, state }));
  } finally {
    db.close();
  }
}
run(process.env, process.argv.slice(2)).catch(() => {
  console.error('Diagnostic disabled or failed');
  process.exitCode = 1;
});
