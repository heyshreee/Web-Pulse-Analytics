import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { rotate } from '../../packages/status-worker/src/delivery/rotate.js';
import { contact } from '../../packages/status-worker/src/delivery/contact.js';

export async function exerciseRotation(db, key) {
  const { registration } = await import('../../packages/server/src/modules/status/consent.js');
  const next = randomBytes(32).toString('hex');
  const client = await db.connect();
  const contacts = async () =>
    (await client.query('select id,channel,generation,address_key,envelope from status_subscribers order by id'))
      .rows;
  const consent = async (action, data) => client.query("select status_consent('sample',$1,$2)", [action, data]);
  const digest = (t) => createHash('sha256').update(t).digest('hex');
  try {
    const email = 'rotate@example.test';
    const pending = registration({ email });
    await consent('subscribe', pending);
    const before = await contacts();
    const index = before.findIndex((r) => r.generation === pending.generation);
    assert.ok(index >= 0 && before.length > 1 && before.some((r) => r.channel === 'webhook'));
    const original = contact(before[index], key);
    const last = before.at(-1);
    const change = (value) =>
      client.query('update status_subscribers set envelope=$1 where id=$2', [value, last.id]);
    await change('X'.repeat(100));
    await assert.rejects(rotate(client, key, next));
    await change(last.envelope);
    assert.ok(JSON.stringify(await contacts()) === JSON.stringify(before));
    assert.equal(await rotate(client, key, next), before.length);
    const after = await contacts();
    for (let i = 0; i < after.length; i++) {
      assert.throws(() => contact(after[i], key));
      assert.ok(JSON.stringify(contact(after[i], next)) === JSON.stringify(contact(before[i], key)));
    }
    process.env.WP_STATUS_CONTACT_KEY = next;
    await consent('verify', { digest: digest(original.verify) });
    await consent('subscribe', registration({ email }));
    assert.equal((await contacts()).length, before.length);
    await consent('unsubscribe', { digest: digest(original.unsubscribe) });
    assert.equal(
      (
        await client.query(
          'select verified_at is not null and revoked_at is not null as ok from status_subscribers where generation=$1',
          [pending.generation],
        )
      ).rows[0].ok,
      true,
    );
    await rotate(client, next, key);
    console.log('Contact rotation, atomic failure, deduplication, old links and reverse rotation passed.');
  } finally {
    process.env.WP_STATUS_CONTACT_KEY = key;
    client.release();
  }
}
