import { Pool } from 'pg';
import { isDeepStrictEqual } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import { databaseConfig } from '../main.js';
import { contact } from './contact.js';
import { sendWebhook } from './webhook.js';
import { credential, origin } from '../platform/transport.js';

const labels = {
  confirmation: 'Confirm your subscription',
  opened: 'Incident opened',
  update: 'Incident update',
  recovery: 'Service recovered',
  maintenance: 'Scheduled maintenance',
  postmortem: 'Incident review',
};

function mail(job, recipient, site) {
  const page = site + '/p/' + job.slug;
  const link = (action, token) => site + '/consent/' + job.consentSlug + '#' + action + '=' + token;
  const { title, message, start, end } = job.body;
  const text =
    job.kind === 'confirmation'
      ? [
          'Confirm email updates for ' + job.page + ' within 30 minutes.',
          link('verify', recipient.verify),
          'If you did not request these updates, ignore this email.',
        ]
      : [
          job.page,
          title,
          message,
          start && start + ' – ' + end,
          page,
          'Unsubscribe',
          link('unsubscribe', recipient.unsubscribe),
        ];
  return { id: job.id, to: recipient.address, subject: labels[job.kind], text: text.filter(Boolean).join('\n\n') };
}

// The adapter retries only explicit non-acceptance. A transport failure may have
// happened after submission and needs reconciliation against the original ID.
export function provider(env) {
  const sink = origin(env.WP_MAIL_ORIGIN);
  const token = credential(env.WP_MAIL_TOKEN);
  if (!env.WP_MAIL_PROVIDER || env.WP_MAIL_PROVIDER === 'adapter') return { sink, token };
  const from = env.WP_MAIL_FROM;
  if (
    env.WP_MAIL_PROVIDER !== 'resend' ||
    (sink !== 'https://api.resend.com' && new URL(sink).hostname !== '127.0.0.1') ||
    typeof from !== 'string' ||
    !/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(from)
  )
    throw Error('Invalid mail provider');
  return { sink, token, from };
}
export async function sendMail(job, recipient, config) {
  const message = mail(job, recipient, config.site);
  const body = config.from
    ? { from: config.from, to: [message.to], subject: message.subject, text: message.text }
    : message;
  const response = await fetch(config.sink + (config.from ? '/emails' : '/messages'), {
    method: 'POST',
    redirect: 'error',
    credentials: 'omit',
    signal: AbortSignal.timeout(5000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + config.token,
      'Idempotency-Key': job.id,
    },
    body: JSON.stringify(body),
  });
  if (config.from && response.ok) {
    const data = await response.json().catch(() => null);
    return typeof data?.id === 'string' && data.id.length > 0 ? 'accepted' : 'uncertain';
  }
  await response.body?.cancel();
  if (config.from && response.status === 429) return 'temporary';
  if (response.ok) return 'accepted';
  if ([429, 503].includes(response.status) && response.headers.get('x-delivery-accepted') === 'false')
    return 'temporary';
  if ([400, 401, 403, 422].includes(response.status)) return 'rejected';
  return 'uncertain';
}
export async function dispatch(pool, config) {
  const {
    rows: [{ job: claim }],
  } = await pool.query('select wp_status.take_delivery($1) job', [Boolean(config.webhook)]);
  if (!claim) return false;
  const payload = async () =>
    (await pool.query('select wp_status.delivery_payload($1,$2) job', [claim.id, claim.lease])).rows[0].job;
  const job = await payload();
  if (!job) return true;
  let result = 'uncertain';
  try {
    const recipient = contact(job, config.key);
    result =
      job.channel === 'webhook'
        ? await config.webhook(job, recipient, { authorize: async () => isDeepStrictEqual(job, await payload()) })
        : await sendMail(job, recipient, config);
  } catch {
    /* Never log provider responses, addresses, credentials or token links. */
  }
  await pool.query('select wp_status.finish_delivery($1,$2,$3)', [job.id, job.lease, result]);
  return true;
}

async function run(env) {
  if (env.WP_STATUS_NOTIFICATIONS !== 'true' || !/^[a-f0-9]{64}$/.test(env.WP_STATUS_CONTACT_KEY || ''))
    throw Error();
  const config = {
    site: origin(env.WP_STATUS_SITE_ORIGIN),
    ...provider(env),
    key: env.WP_STATUS_CONTACT_KEY,
    webhook: env.WP_STATUS_WEBHOOKS === 'true' ? sendWebhook : null,
  };
  const pool = new Pool({
    ...databaseConfig(env.WP_DISPATCH_DATABASE_URL),
    options: '-c role=wp_status_dispatch',
    application_name: 'status-delivery',
    max: 1,
  });
  pool.on('error', () => console.error('Delivery storage unavailable'));
  try {
    const {
      rows: [{ safe }],
    } = await pool.query(`select current_user='wp_status_dispatch' and not
      (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication or rolinherit)
      as safe from pg_roles where rolname=session_user`);
    if (!safe) throw Error();
    const stop = new AbortController();
    process.once('SIGINT', () => stop.abort());
    process.once('SIGTERM', () => stop.abort());
    while (!stop.signal.aborted) {
      try {
        if (await dispatch(pool, config)) continue;
      } catch {
        console.error('Delivery cycle interrupted');
      }
      await sleep(1000);
    }
  } finally {
    await pool.end();
  }
}
if (import.meta.main)
  run(process.env).catch(() => {
    console.error('Delivery disabled or unavailable');
    process.exitCode = 1;
  });
