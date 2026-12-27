import { memo, useMemo, useState } from 'react';
import { trafficLabels, trafficTicks } from '../../utils/trafficAxis';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from 'recharts';

const CustomTrafficTooltip = ({ active, payload, label }) => {
  if (!active || !payload || !payload.length) return null;
  const data = payload[0]?.payload || {};
  const dateStr = data.detail ?? label;

  return (
    <div className="bg-[var(--wp-bg-surface)] border border-[var(--wp-border-default)] rounded-md p-2.5 text-[11px] font-mono space-y-1.5 z-50 min-w-[130px]">
      <div className="text-[var(--wp-text-muted)] font-medium text-[10px] uppercase border-b border-[var(--wp-border-subtle)] pb-1">
        {dateStr}
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[var(--wp-text-secondary)]">Events:</span>
        <span className="font-bold text-[var(--wp-text-primary)] tabular-nums">
          {(data.views ?? 0).toLocaleString()}
        </span>
      </div>
      {data.visitors !== undefined && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-[var(--wp-text-secondary)]">Visitors:</span>
          <span className="font-medium text-[var(--wp-text-secondary)] tabular-nums">
            {(data.visitors ?? 0).toLocaleString()}
          </span>
        </div>
      )}
      {data.sessions !== undefined && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-[var(--wp-text-secondary)]">Sessions:</span>
          <span className="font-medium text-[var(--wp-text-secondary)] tabular-nums">
            {(data.sessions ?? 0).toLocaleString()}
          </span>
        </div>
      )}
    </div>
  );
};

// Keep chart geometry ready at the current container size. Switching only
// changes visibility, so neither a resize observer nor a chart tween gates paint.
const TrafficChart = memo(function TrafficChart({ trafficData, gradient, range }) {
  const [width, setWidth] = useState(640);
  const points = useMemo(() => trafficLabels(trafficData, range), [trafficData, range]);
  const labels = new Map(points.map(p => [p.fullDate, p.name]));
  return (
    <ResponsiveContainer
      width="100%"
      height="100%"
      minWidth={0}
      minHeight={340}
      initialDimension={{ width: 640, height: 340 }}
      onResize={nextWidth => setWidth(nextWidth)}
    >
      <AreaChart data={points} margin={{ top: 12, right: 24, left: 2, bottom: 4 }}>
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--wp-chart-1)" stopOpacity={0.16} />
            <stop offset="100%" stopColor="var(--wp-chart-1)" stopOpacity={0.0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--wp-chart-grid)" vertical={false} />
        <XAxis
          dataKey="fullDate"
          ticks={trafficTicks(points, width)}
          tickFormatter={value => labels.get(value)}
          interval={0}
          tickMargin={10}
          tick={{ fill: 'var(--wp-text-muted)', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
          axisLine={{ stroke: 'var(--wp-border-subtle)' }}
          tickLine={false}
        />
        <YAxis
          tick={{ fill: 'var(--wp-text-muted)', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
          axisLine={false}
          tickLine={false}
          width="auto"
          tickMargin={8}
          allowDecimals={false}
          domain={[0, "auto"]}
          tickCount={6}
        />
        <Tooltip isAnimationActive={false} content={<CustomTrafficTooltip />} />
        <Area isAnimationActive={false}
          type="monotone"
          dataKey="views"
          name="Events"
          stroke="var(--wp-chart-1)"
          strokeWidth={1.75}
          activeDot={{ r: 4 }}
          fillOpacity={1}
          fill={`url(#${gradient})`}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
});

export default TrafficChart;
