// Keep both endpoints and distribute the intervening labels across actual samples.
export function trafficTicks(points, width) {
  const last = points.length - 1;
  if (last < 1) return points.map(point => point.fullDate);
  const intervals = Math.min(last, 6, Math.max(1, Math.floor((width - 80) / 66)));
  return Array.from({ length: intervals + 1 }, (_, i) =>
    points[Math.round(i * last / intervals)].fullDate);
}

export function trafficLabels(points, range) {
  const daily = range === '7d' || range === '30d';
  const day = new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', ...(daily && { timeZone: 'UTC', year: 'numeric' }),
  });
  const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return points.map(point => {
    const at = Date.parse(point.fullDate);
    if (!Number.isFinite(at)) return point;
    const name = daily ? point.name : clock.format(at);
    return { ...point, name, detail: daily ? day.format(at) + ' UTC' : day.format(at) + ', ' + name };
  });
}
