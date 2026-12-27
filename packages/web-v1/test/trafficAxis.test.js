import { expect, test } from 'vitest';
import { trafficLabels, trafficTicks } from '../src/utils/trafficAxis';

test('all ranges fit the available width and show the most recent sample', () => {
  for (const count of [7, 24, 30]) {
    const points = Array.from({ length: count }, (_, fullDate) => ({ fullDate }));
    for (const width of [260, 375, 540, 900]) {
      const ticks = trafficTicks(points, width);
      expect(ticks[0]).toBe(0);
      expect(ticks.at(-1)).toBe(count - 1);
      expect(new Set(ticks).size).toBe(ticks.length);
      expect(ticks.length).toBeLessThanOrEqual(7);
      for (let i = 1; i < ticks.length; i++) {
        expect((ticks[i] - ticks[i - 1]) * (width - 80) / (count - 1)).toBeGreaterThan(46);
      }
    }
  }
});

test('intraday labels and tooltips use local time, daily timestamps stay on the UTC date', () => {
  const fullDate = new Date(2026, 11, 27, 20, 0).toISOString();
  for (const range of ['realtime', '24h']) {
    const [point] = trafficLabels([{ fullDate, name: 'stale' }], range);
    expect(point.name).toBe('20:00');
    expect(point.detail).toBe('Dec 27, 20:00');
  }
  const [daily] = trafficLabels([{ fullDate: '2026-12-27T00:00:00Z', name: 'Dec 27' }], '30d');
  expect(daily.detail).toBe('Dec 27, 2026 UTC');
});
