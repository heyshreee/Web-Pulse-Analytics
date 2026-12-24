import test from 'node:test';
import assert from 'node:assert/strict';
import { createRanges } from '../src/services/dashboardRanges.js';

test('rolling chart boundaries, shared access and distinct sessions use one UTC cutoff', () => {
  const now = Date.parse('2026-12-20T12:34:45Z');
  const aggregate = createRanges(now);
  const activity = [];
  for (const timestamp of ['20T12:34:46', '20T12:34:20', '20T12:05:00', '20T12:04:59',
    '19T13:00:00', '19T12:59:59', '14T00:00:00', '13T23:59:59']) {
    const time = '2026-12-' + timestamp + 'Z';
    aggregate.view({ created_at: time, visitor_id: 'a', session_id: 'one' });
    aggregate.visitor({ last_seen: time, country: 'IN', referrer: 'https://example.org/path' });
    activity.push({ timestamp: time });
  }
  aggregate.view({ created_at: '2026-12-20T14:15:00+02:00', visitor_id: 'a', session_id: 'two' });
  aggregate.event({ occurred_at: '2026-12-18T12:00:00Z' });
  aggregate.shared({ occurred_at: '2026-12-20T12:20:00Z' });
  const data = aggregate.finish(activity, true);
  for (const [key, count, size, custom] of [['realtime', 3, 30, 0], ['24h', 5, 24, 0], ['7d', 7, 7, 1], ['30d', 8, 30, 1]]) {
    const item = data[key];
    assert.equal(item.range, key);
    assert.equal(item.trafficData.length, size);
    assert.equal(item.trafficData.reduce((sum, bucket) => sum + bucket.views, 0), count);
    assert.equal(item.sessions, 2);
    assert.equal(item.eventsCount, count + custom);
    assert.equal(item.organizationEvents, count + custom + 1);
    assert.deepEqual(item.sourceData, [{ name: 'example.org', value: count - 1 }]);
    assert.equal(item.liveActivity.length, count - 1);
  }
  assert.equal(aggregate.finish([], false)['30d'].organizationEvents, undefined);
  assert.equal(createRanges(now).finish([], false)['7d'].eventsCount, 0);
});
