import { createCipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { Client } from 'pg';
import { databaseConfig } from '../main.js';
import { contact } from './contact.js';

// Offline maintenance only. The dispatcher and API roles have no direct table access.
export async function rotate(client, previous, next) {
  if (![previous, next].every((k) => typeof k === 'string' && /^[a-f0-9]{64}$/.test(k)) || previous === next)
    throw Error('Invalid rotation keys');
  const key = Buffer.from(next, 'hex');
  let count = 0;
  await client.query('BEGIN');
  try {
    await client.query(
      "SET LOCAL lock_timeout='3s'; LOCK public.status_subscribers,public.status_notifications IN ACCESS EXCLUSIVE MODE",
    );
    if ((await client.query("SELECT 1 FROM public.status_notifications WHERE state='sending' LIMIT 1")).rowCount)
      throw Error('In-flight deliveries');
    let cursor = null;
    for (;;) {
      const { rows } = await client.query(
        'SELECT id,page_id,channel,generation,envelope FROM public.status_subscribers WHERE $1::uuid IS NULL OR id>$1 ORDER BY id LIMIT 100',
        [cursor],
      );
      if (!rows.length) break;
      for (const row of rows) {
        const data = contact(row, previous);
        const fingerprint = createHmac('sha256', key)
          .update('address:' + row.channel + ':' + data.address)
          .digest('hex');
        const addressKey = createHash('sha256')
          .update(row.page_id + ':' + fingerprint)
          .digest('hex');
        const iv = randomBytes(12);
        const cipher = createCipheriv('aes-256-gcm', key, iv);
        cipher.setAAD(Buffer.from(row.channel + ':' + row.generation));
        const encrypted = Buffer.concat([cipher.update(JSON.stringify(data)), cipher.final()]);
        const envelope = Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
        await client.query('UPDATE public.status_subscribers SET envelope=$2,address_key=$3 WHERE id=$1', [
          row.id,
          envelope,
          addressKey,
        ]);
        count++;
        cursor = row.id;
      }
    }
    await client.query('COMMIT');
    return count;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function run(env) {
  if (env.WP_ROTATION_FREEZE !== 'confirmed') throw Error();
  const client = new Client({
    ...databaseConfig(env.WP_ROTATION_DATABASE_URL),
    options: '',
    application_name: 'status-key-rotation',
  });
  await client.connect();
  try {
    const count = await rotate(client, env.WP_STATUS_CONTACT_KEY, env.WP_NEXT_CONTACT_KEY);
    console.info('Re-encrypted contacts', count);
  } finally {
    await client.end();
  }
}
if (import.meta.main)
  run(process.env).catch(() => {
    console.error('Rotation failed. Verify transaction state before resuming.');
    process.exitCode = 1;
  });
