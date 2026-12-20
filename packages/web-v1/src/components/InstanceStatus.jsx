import { useEffect, useState } from 'react';
import { apiRequest } from '../utils/api';

const count = value => Number.isFinite(value) && value >= 0 ? value.toLocaleString() : '—';

export function InstanceDetails({ usage }) {
    if (usage?.edition !== 'community') return null;
    const entries = [
        ['Owned projects', usage.projectCount],
        ['Events this month (UTC)', usage.totalViews],
        ['API requests per minute', usage.apiRequestsPerMinute],
        ['Ingestion events per second', usage.ingestionEventsPerSecond],
    ];
    return (
        <>
            <p role="status">Database read succeeded for your account. Usage covers projects you own.</p>
            {usage.instance && (
                <p>Instance totals for administrators · {count(usage.instance.accounts)} accounts · {count(usage.instance.projects)} projects</p>
            )}
            <dl className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {entries.map(([label, value]) => (
                    <div key={label}>
                        <dt className="text-[var(--wp-text-muted)]">{label}</dt>
                        <dd className="wp-metric-mono text-[var(--wp-text-primary)]">{count(value)}</dd>
                    </div>
                ))}
            </dl>
        </>
    );
}

export default function InstanceStatus() {
    const [attempt, setAttempt] = useState(0);
    const [usage, setUsage] = useState(null);
    useEffect(() => {
        let active = true;
        apiRequest('/usage?instance=1').then(result => {
            if (active) setUsage(result?.edition === 'community' ? result : false);
        }).catch(() => {
            if (active) setUsage(false);
        });
        return () => { active = false; };
    }, [attempt]);

    return (
        <section className="wp-panel text-xs text-[var(--wp-text-secondary)]">
            <div className="wp-panel-header">
                <h2 className="wp-title-card">Self-hosted Community Edition</h2>
                <button type="button" disabled={usage === null} onClick={() => {
                    setUsage(null);
                    setAttempt(value => value + 1);
                }}>Refresh</button>
            </div>
            <div className="p-4 space-y-3">
                {usage === null && <p role="status">Checking database access…</p>}
                {usage === false && <p role="alert">Could not verify database access. Check your API connection and refresh.</p>}
                <InstanceDetails usage={usage} />
                <h3 className="wp-title-card">Backups and maintenance</h3>
                <p>Your instance operator manages backups outside this dashboard. Before upgrading, back up PostgreSQL and uploaded media separately and verify recovery on an isolated host.</p>
            </div>
        </section>
    );
}
