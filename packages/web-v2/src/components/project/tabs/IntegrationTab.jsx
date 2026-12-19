import { trackerScriptUrl } from '../../../utils/snippetGenerator';
import { addWebPulseSources } from '@webpulse/utilities';
import { useId, useState, useEffect, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useDeployment } from '../../../context/deployment';
import {
  AlertTriangle, Settings, Plus, Trash2, Eye, EyeOff,
  CheckCircle, Loader2, BookOpen, Shield, ShieldOff, RefreshCw, KeyRound, Activity
} from 'lucide-react';
import { apiRequest, absoluteApiUrl } from '../../../utils/api';
import { useToast } from '../../../context/ToastContext';
import SyntaxHighlighter from 'react-syntax-highlighter/dist/esm/prism-light';
import markup from 'react-syntax-highlighter/dist/esm/languages/prism/markup';
import javascript from 'react-syntax-highlighter/dist/esm/languages/prism/javascript';
import php from 'react-syntax-highlighter/dist/esm/languages/prism/php';
import python from 'react-syntax-highlighter/dist/esm/languages/prism/python';
import powershell from 'react-syntax-highlighter/dist/esm/languages/prism/powershell';
import { atomDark } from 'react-syntax-highlighter/dist/esm/styles/prism';
import CopyButton from '../../CopyButton';

SyntaxHighlighter.registerLanguage('markup', markup);
SyntaxHighlighter.registerLanguage('javascript', javascript);
SyntaxHighlighter.registerLanguage('php', php);
SyntaxHighlighter.registerLanguage('python', python);
SyntaxHighlighter.registerLanguage('powershell', powershell);

const BROWSER_METHODS = [
  { id: 'cdn', label: 'CDN (Recommended)', file: 'index.html (<head>)' },
  { id: 'html', label: 'HTML', file: 'index.html (<head>)' },
  { id: 'vanilla', label: 'Vanilla JS', file: 'app.js / index.html' },
  { id: 'react', label: 'React', file: 'src/main.jsx or src/App.jsx' },
  { id: 'nextjs', label: 'Next.js App Router', file: 'app/layout.tsx' },
  { id: 'nextjs-pages', label: 'Next.js Pages Router', file: 'pages/_app.tsx' },
  { id: 'vue', label: 'Vue.js', file: 'src/App.vue' },
];

const SERVER_METHODS = [
  { id: 'node', label: 'Node.js', file: 'server/analytics.js' },
  { id: 'php', label: 'PHP', file: 'src/Analytics.php' },
  { id: 'python', label: 'Python', file: 'analytics_client.py' },
  { id: 'curl', label: 'cURL', file: 'Terminal / CI check' },
  { id: 'api', label: 'REST API', file: 'Custom HTTP client' },
];

const MIGRATION_LABELS = {
  primary_only: { title: 'Primary ID active', desc: 'Using current primary tracking ID with no legacy aliases.' },
  legacy_active: { title: 'Legacy ID active', desc: 'Previous ID remains active until you revoke it.' },
  waiting_for_new_events: { title: 'Waiting for new events', desc: 'No events have been recorded for the new tracking ID yet.' },
  new_id_detected: { title: 'New ID detected', desc: 'Events are arriving through the new primary tracking ID.' },
  both_ids_receiving_traffic: { title: 'Both IDs receiving traffic', desc: 'New and previous IDs are both active; some installations may still need updates.' },
  previous_id_revoked: { title: 'Previous ID revoked', desc: 'Previous tracking ID is disabled and rejected at ingestion.' },
};

function maskTrackingId(id) {
  if (!id || id.length <= 12) return id || '—';
  return `${id.slice(0, 8)}••••••••${id.slice(-4)}`;
}

function formatTimestamp(iso) {
  if (!iso) return 'No events yet';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function SetupOptions({ title, children }) {
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  return (
    <section className="card">
      <button type="button" className="flex w-full items-center justify-between p-4 text-left text-sm font-medium"
        aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpanded(value => !value)}>
        {title}
        <span aria-hidden="true">{expanded ? '−' : '+'}</span>
      </button>
      <div id={panelId} hidden={!expanded}>{children}</div>
    </section>
  );
}

export default function IntegrationTab({
  project,
  trackingId: propTrackingId,
  onTrackingIdLoaded,
  onTrackingIdRegenerated,
  snippetType, setSnippetType, activeSnippet, snippetLanguage,
  trackingUrl,
  allowedOrigins, setAllowedOrigins, editingSecurity, setEditingSecurity,
  saving, usageStats, onSaveSecurity
}) {
  const { idOrName: routeId } = useParams();
  const idOrName = project?.id || routeId;
  const { showToast } = useToast();
  const [verifiedOrigins, setVerifiedOrigins] = useState([]);
  const [newOrigin, setNewOrigin] = useState('');
  const [verifyMethod, setVerifyMethod] = useState('dns_txt');
  const [originsLoading, setOriginsLoading] = useState(true);
  const [originsError, setOriginsError] = useState(false);
  const [originActionId, setOriginActionId] = useState(null);

  const [trackingState, setTrackingState] = useState(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [revealId, setRevealId] = useState(false);
  const [showRegenModal, setShowRegenModal] = useState(false);
  const [regenBusy, setRegenBusy] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [revokeBusy, setRevokeBusy] = useState(false);
  const [verifyingInstall, setVerifyingInstall] = useState(false);

  const activeTrackingId = propTrackingId || project?.tracking_id || '';
  const { community } = useDeployment();
  const cdnUrl = trackerScriptUrl();
  const eventsEndpoint = trackingUrl ? trackingUrl.replace(/\/track\/[^/]+$/, '/track/events') : `${absoluteApiUrl()}/track/events`;
  const countEndpoint = trackingUrl ? trackingUrl.replace(/\/track\/[^/]+$/, '/analytics/count') : `${absoluteApiUrl()}/analytics/count`;
  const originLimit = community ? Infinity : usageStats?.limits?.origins_per_project ?? usageStats?.allowedOriginsLimit ?? 3;

  const isBrowserMethod = BROWSER_METHODS.some((m) => m.id === snippetType);
  const activeMethodMeta = [...BROWSER_METHODS, ...SERVER_METHODS].find((m) => m.id === snippetType) || BROWSER_METHODS[0];

  const loadVerifiedOrigins = useCallback(async () => {
    if (!idOrName) return;
    setOriginsLoading(true);
    try {
      const data = await apiRequest(`/projects/${encodeURIComponent(idOrName)}/origins`);
      const rows = Array.isArray(data) ? data : data?.origins;
      if (!Array.isArray(rows)) throw new Error('Invalid origins');
      setOriginsError(false);
      setVerifiedOrigins(rows);
      if (rows.length) {
        setEditingSecurity(false);
        setAllowedOrigins(rows.filter(row => row.status === 'verified').map(row => row.origin));
      }
      return rows;
    } catch {
      setOriginsError(true);
    } finally {
      setOriginsLoading(false);
    }
  }, [idOrName, setAllowedOrigins, setEditingSecurity]);

  const loadTrackingIds = useCallback(async () => {
    if (!idOrName) return;
    setTrackingLoading(true);
    try {
      const data = await apiRequest(`/projects/${encodeURIComponent(idOrName)}/tracking-ids`);
      setTrackingState(data);
      if (data?.primary?.tracking_id) onTrackingIdLoaded?.(data.projectId, data.primary.tracking_id);
      return data;
    } catch {
      setTrackingState(null);
      return null;
    } finally {
      setTrackingLoading(false);
    }
  }, [idOrName, onTrackingIdLoaded]);

  useEffect(() => {
    loadVerifiedOrigins();
    loadTrackingIds();
  }, [loadVerifiedOrigins, loadTrackingIds]);

  const handleVerifyInstallation = async () => {
    setVerifyingInstall(true);
    const [data, websites] = await Promise.all([loadTrackingIds(), loadVerifiedOrigins()]);
    setVerifyingInstall(false);
    if (!websites) {
      showToast('Could not check your websites. Try again.', 'error');
    } else if (websites.length && !websites.some(site => site.status === 'verified')) {
      showToast('Browser tracking is paused. Verify or unblock a website in step 1.', 'info');
    } else if (!data?.registryAvailable) {
      showToast('Tracking ID verification is unavailable.', 'error');
    } else if (data.primary?.last_event_at) {
      showToast('Event detected on the current tracking ID.', 'success');
    } else {
      showToast('Waiting for the first event on the current tracking ID.', 'info');
    }
  };

  const handleRegenerateTrackingId = async () => {
    if (!idOrName) return;
    setRegenBusy(true);
    try {
      const res = await apiRequest(`/projects/${encodeURIComponent(idOrName)}/tracking-ids/regenerate`, {
        method: 'POST',
      });
      setShowRegenModal(false);
      setRevealId(true);
      if (res?.state) setTrackingState({ ...res.state, trackingId: res.trackingId });
      if (res?.trackingId) onTrackingIdRegenerated?.(res.trackingId);
      showToast('New 256-bit tracking ID generated. Previous ID remains active for migration.', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to regenerate tracking ID', 'error');
    } finally {
      setRegenBusy(false);
    }
  };

  const handleRevokeLegacyId = async () => {
    if (!idOrName || !revokeTarget) return;
    setRevokeBusy(true);
    try {
      const res = await apiRequest(`/projects/${encodeURIComponent(idOrName)}/tracking-ids/revoke`, {
        method: 'POST',
        body: JSON.stringify({ trackingId: revokeTarget }),
      });
      setRevokeTarget(null);
      if (res?.state) setTrackingState((prev) => ({ ...prev, ...res.state }));
      showToast('Previous tracking ID revoked. Ingestion from that ID is now blocked.', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to revoke tracking ID', 'error');
    } finally {
      setRevokeBusy(false);
    }
  };

  const handleAddVerifiedOrigin = async (e) => {
    e.preventDefault();
    if (!newOrigin.trim() || !idOrName) return;
    setOriginActionId('add');
    try {
      await apiRequest(`/projects/${encodeURIComponent(idOrName)}/origins`, {
        method: 'POST',
        body: JSON.stringify({ origin: newOrigin.trim(), verificationMethod: verifyMethod })
      });
      setNewOrigin('');
      showToast('Website added. Follow the steps to verify ownership.', 'success');
      await loadVerifiedOrigins();
    } catch (err) {
      showToast(err.message || 'Failed to add origin', 'error');
    } finally {
      setOriginActionId(null);
    }
  };

  const handleVerifyOrigin = async (originId, method) => {
    setOriginActionId(originId);
    try {
      await apiRequest(`/projects/${encodeURIComponent(idOrName)}/origins/${originId}/verify`, {
        method: 'POST',
        body: JSON.stringify({ method })
      });
      showToast('Origin verified successfully!', 'success');
      await loadVerifiedOrigins();
    } catch (err) {
      showToast(err.message || 'Verification failed', 'error');
    } finally {
      setOriginActionId(null);
    }
  };

  const handleToggleBlockOrigin = async (originId, blocked) => {
    setOriginActionId(originId);
    try {
      await apiRequest(`/projects/${encodeURIComponent(idOrName)}/origins/${originId}/block`, {
        method: 'PATCH',
        body: JSON.stringify({ blocked })
      });
      showToast(blocked ? 'Origin blocked' : 'Origin unblocked', 'success');
      await loadVerifiedOrigins();
    } catch (err) {
      showToast(err.message || 'Failed to update origin', 'error');
    } finally {
      setOriginActionId(null);
    }
  };

  const handleDeleteVerifiedOrigin = async (originId) => {
    setOriginActionId(originId);
    try {
      await apiRequest(`/projects/${encodeURIComponent(idOrName)}/origins/${originId}`, {
        method: 'DELETE'
      });
      if (verifiedOrigins.length === 1) setAllowedOrigins([]);
      showToast('Origin removed', 'success');
      await loadVerifiedOrigins();
    } catch (err) {
      showToast(err.message || 'Failed to remove origin', 'error');
    } finally {
      setOriginActionId(null);
    }
  };

  const [policyInput, setPolicyInput] = useState('');
  const usesApiScript = snippetType === 'html' || snippetType === 'vanilla';
  const connectOrigin = new URL(eventsEndpoint, absoluteApiUrl()).origin;
  const scriptOrigin = usesApiScript ? connectOrigin : new URL(cdnUrl).origin;
  const csp = addWebPulseSources(policyInput, { script: scriptOrigin, connect: connectOrigin });
  const primaryMeta = trackingState?.primary;
  const legacyIds = trackingState?.legacyIds || [];
  const revokedIds = trackingState?.revokedIds || [];
  const migrationStatus = trackingState?.migrationStatus || 'primary_only';
  const migrationInfo = MIGRATION_LABELS[migrationStatus] || MIGRATION_LABELS.primary_only;
  const canEditAllowlist = !originsLoading && !originsError && verifiedOrigins.length === 0;
  const hasSavedOrigins = editingSecurity ? Boolean(project?.allowed_origins) : allowedOrigins.some(value => value.trim());
  const hasVerifiedOrigin = verifiedOrigins.some((o) => o.status === 'verified');
  const browserPaused = verifiedOrigins.length > 0 && !hasVerifiedOrigin;
  const primaryReceiving = !originsError && !browserPaused && Boolean(primaryMeta?.last_event_at);
  const legacyReceiving = legacyIds.some((id) => Date.parse(id.last_event_at) >= Date.parse(primaryMeta?.created_at));

  return (
    <div className="space-y-6">
        <div className="card card-pad">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-semibold mb-0.5">1. Add your website ({verifiedOrigins.length}{!community && ` / ${originLimit}`})</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Enter your website address, then prove you own it. Add www and other subdomains separately.
              {canEditAllowlist && hasSavedOrigins && <strong className="block mt-2">Adding a website replaces your manual list. Tracking will pause for sites you haven’t verified.</strong>}</p>
            </div>
            <button type="button" onClick={loadVerifiedOrigins} disabled={originsLoading} className="btn-secondary btn-sm self-start">
              <RefreshCw className={`h-4 w-4 ${originsLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

           {originsError && <p role="alert" className="text-xs mb-3">Couldn’t load websites. Click Refresh to try again.</p>}
        <form onSubmit={handleAddVerifiedOrigin} className="flex flex-col sm:flex-row gap-2 mb-4">
            <input
              type="url"
              aria-label="Website address" value={newOrigin}
              onChange={(e) => setNewOrigin(e.target.value)}
              placeholder="https://example.com"
              disabled={verifiedOrigins.length >= originLimit}
              className="input font-mono text-xs flex-1"
              required
            />
            <select
              aria-label="Verification method" value={verifyMethod}
              onChange={(e) => setVerifyMethod(e.target.value)}
              className="select font-mono text-xs sm:w-40"
            >
              <option value="dns_txt">DNS TXT</option>
              <option value="file">Verification File</option>
            </select>
            <button
              type="submit"
              disabled={originsLoading || originsError || originActionId === 'add' || verifiedOrigins.length >= originLimit}
              className="btn-primary btn-sm shrink-0"
            >
              {originActionId === 'add' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Add website
            </button>
          </form>

          <div className="space-y-2.5">
            {verifiedOrigins.map((item) => (
              <div key={item.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 font-mono break-all">
                    <span className="font-medium">{item.origin}</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] uppercase border border-slate-300 dark:border-slate-700">{item.status}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(item.status === 'pending' || (item.status === 'verified' && item.dns_missing_since)) && (
                      <button type="button" onClick={() => handleVerifyOrigin(item.id, item.verification_method || 'dns_txt')} disabled={originActionId === item.id} className="btn-primary btn-sm">
                        {originActionId === item.id ? 'Verifying…' : 'Verify'}
                      </button>
                    )}
                    <button type="button" onClick={() => handleToggleBlockOrigin(item.id, item.status !== 'blocked')} disabled={originActionId === item.id} className="btn-secondary btn-sm">
                      {item.status === 'blocked' ? <Shield className="h-3.5 w-3.5" /> : <ShieldOff className="h-3.5 w-3.5" />}
                      {item.status === 'blocked' ? 'Unblock' : 'Block'}
                    </button>
                    <button type="button" onClick={() => handleDeleteVerifiedOrigin(item.id)} disabled={originActionId === item.id} className="icon-btn" title="Remove origin">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                {item.status === 'verified' && item.dns_missing_since && (
                <p role="alert" className="text-xs">
                  DNS record missing. Tracking is still active. {item.dns_enforced
                    ? 'Restore the record by ' + new Date(Date.parse(item.dns_missing_since) + 7 * 86400000).toLocaleString() + ' to avoid a pause.'
                    : 'This existing website will keep working. Please restore the record.'}
                </p>
              )}
              {item.status !== 'blocked' && item.instructions && (item.status === 'pending' || item.verification_method === 'dns_txt') && (
                <details open={item.status === 'pending' || Boolean(item.dns_missing_since)}>
                  <summary className="cursor-pointer text-xs mb-2">{item.verification_method === 'file' ? 'Upload this verification file' : 'DNS record details'}</summary>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 space-y-1">
                    {item.verification_method === 'file' ? (
                      <div className="break-all">
                        <div>Publish a plain text file at {item.instructions.file.url}</div>
                        <div>File contents <code>{item.instructions.file.content}</code></div>
                      </div>
                    ) : (
                      <div className="space-y-2 text-xs font-sans">
                      <p>In your domain provider’s DNS settings, add a TXT record. If the provider adds your domain automatically, leave that part out of the name.</p>
                      {[['Name', item.instructions.dns_txt.host], ['Value', item.instructions.dns_txt.value]].map(([label, text]) => (
                        <div key={label} className="flex flex-wrap items-center gap-2">
                          <strong>{label}</strong><code className="break-all">{text}</code>
                          <CopyButton text={text} label={'Copy ' + label.toLowerCase()} size="sm" />
                        </div>
                      ))}
                      <p>Save the record, wait for DNS to update, then click Verify. Keep the record in place. We check daily and notify the owner in WebPulse if it goes missing. {item.dns_enforced && 'After 7 days without a matching record, tracking pauses until you verify again.'}</p>
                    </div>
                    )}
                  </div>
                </details>
              )}
              </div>
            ))}
          </div>
        </div>
      <div className="card card-pad">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="section-title mb-1">2. Install the tracker</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {isBrowserMethod ? <>Copy this snippet into <code>{activeMethodMeta.file}</code> once. Your tracking ID is already included.</> : 'Run this on your server only. Keep your API key private.'}
            </p>
          </div>
          <Link to="/api" className="btn-secondary btn-sm shrink-0">
            <BookOpen className="h-4 w-4" />
            Full API Reference
          </Link>
        </div>

        <label className="flex flex-wrap gap-3 items-center text-xs mb-3">
          Platform
          <select className="input text-xs max-w-full" value={snippetType} onChange={e => setSnippetType(e.target.value)}>
            {[['Website', BROWSER_METHODS], ['Server and API', SERVER_METHODS]].map(([title, methods]) => (
              <optgroup key={title} label={title}>
                {methods.map(method => <option key={method.id} value={method.id}>{method.label}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        {/* Snippet Block */}
        <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 shadow-lg mb-6">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-900">
            <span className="text-[10px] font-semibold text-slate-400 font-mono uppercase tracking-widest">
              {activeMethodMeta.label} · {snippetLanguage} · {activeMethodMeta.file}
            </span>
            <CopyButton text={activeSnippet} label="Copy snippet" size="sm" />
          </div>

          <SyntaxHighlighter
            language={snippetLanguage}
            style={atomDark}
            customStyle={{
              margin: 0,
              padding: '1.25rem',
              backgroundColor: 'transparent',
              fontSize: '13px',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
              lineHeight: '1.5',
              maxHeight: '420px'
            }}
            wrapLongLines={true}
          >
            {activeSnippet}
          </SyntaxHighlighter>
        </div>

      </div>
      <div className="card card-pad">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-2.5">
            <Activity className="h-5 w-5 text-slate-700 dark:text-slate-200" />
            <div>
              <h2 className="section-title mb-0.5">3. Check your installation</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Publish your changes, visit your website, then click Verify Installation.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleVerifyInstallation}
            disabled={verifyingInstall || trackingLoading || regenBusy}
            className="btn-secondary btn-sm shrink-0"
          >
            {verifyingInstall ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Verify Installation
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">Tracking</div>
            <div className="font-mono text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${primaryReceiving ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              {trackingLoading || originsLoading ? 'Checking…' : originsError ? 'Status unavailable' : browserPaused ? 'Browser tracking paused' : !trackingState?.registryAvailable ? 'Verification unavailable' : primaryReceiving ? 'Events received' : 'Waiting for the first event'}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">Last event</div>
            <div className="font-mono text-slate-900 dark:text-slate-100 truncate">
              {formatTimestamp(primaryMeta?.last_event_at)}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">Previous tracking IDs</div>
            <div className="font-mono text-slate-900 dark:text-slate-100">
              {!trackingState?.registryAvailable ? 'Unavailable' : legacyReceiving ? 'Events since rotation' : 'No events since rotation'}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">Website</div>
            <div className="font-mono text-slate-900 dark:text-slate-100">
              {originsError ? 'Status unavailable' : originsLoading ? 'Checking…' :
                hasVerifiedOrigin ? 'Verified' : verifiedOrigins.length ? 'Verification needed' :
                hasSavedOrigins ? 'Allowlist saved' : 'No websites added'}
            </div>
          </div>
        </div>
      </div>

      <SetupOptions title="Tracking ID and previous IDs">
      <div className="card card-pad">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-slate-700 dark:text-slate-200" />
            <div>
              <h2 className="section-title mb-0.5">Tracking ID Management</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Public 256-bit identifier for browser embeds. Keep private <code className="font-mono">wpk_*</code> API keys strictly server-side.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowRegenModal(true)}
            disabled={trackingLoading || !trackingState?.canRegenerate}
            className="btn-secondary btn-sm shrink-0 disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" />
            Regenerate Tracking ID
          </button>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Current Primary Tracking ID</span>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase border border-emerald-500/30 bg-emerald-500/10 text-emerald-500">
                  {activeTrackingId.length >= 40 ? '256-bit Active' : 'Legacy Format Active'}
                </span>
              </div>
              <code className="text-xs font-mono text-slate-900 dark:text-slate-100 break-all">
                {revealId ? activeTrackingId : maskTrackingId(activeTrackingId)}
              </code>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setRevealId((prev) => !prev)}
                className="btn-secondary btn-sm"
                aria-label={revealId ? 'Hide tracking ID' : 'Reveal tracking ID'}
              >
                {revealId ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {revealId ? 'Hide' : 'Reveal'}
              </button>
              <CopyButton text={activeTrackingId} label="Copy ID" size="sm" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-mono text-slate-500 dark:text-slate-400 pt-2.5 border-t border-slate-200 dark:border-slate-800">
            <span>Created: {primaryMeta?.created_at ? formatTimestamp(primaryMeta.created_at) : '—'}</span>
            <span>Last event: {formatTimestamp(primaryMeta?.last_event_at)}</span>
            <span>Active legacy aliases: {legacyIds.length} / {trackingState?.maxLegacyAliases ?? 5}</span>
          </div>
        </div>
      </div>

      <div className="card card-pad">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="section-title mb-0.5">Previous Tracking IDs & Migration</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              <strong className="text-slate-900 dark:text-white">{migrationInfo.title}:</strong> {migrationInfo.desc}
            </p>
          </div>
          <button type="button" onClick={loadTrackingIds} disabled={trackingLoading} className="btn-secondary btn-sm shrink-0">
            <RefreshCw className={`h-4 w-4 ${trackingLoading ? 'animate-spin' : ''}`} />
            Refresh Status
          </button>
        </div>

        <div className="space-y-2.5 mb-4">
          {legacyIds.map((item) => (
            <div key={item.id || item.tracking_id} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <code className="font-mono text-slate-900 dark:text-slate-100 truncate">{item.tracking_id}</code>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase border border-amber-500/30 bg-amber-500/10 text-amber-500">
                    Legacy Active
                  </span>
                </div>
                <div className="font-mono text-slate-500 dark:text-slate-400">
                  Created: {formatTimestamp(item.created_at)} · Last event: {formatTimestamp(item.last_event_at)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRevokeTarget(item.tracking_id)}
                className="btn-secondary btn-sm text-rose-500 border-rose-500/30 shrink-0"
              >
                Revoke Previous ID
              </button>
            </div>
          ))}

          {revokedIds.map((item) => (
            <div key={item.id || item.tracking_id} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 opacity-70 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <code className="font-mono line-through truncate">{item.tracking_id}</code>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase border border-slate-300 dark:border-slate-700">
                    Revoked
                  </span>
                </div>
                <div className="font-mono text-slate-500 dark:text-slate-400">
                  Revoked: {formatTimestamp(item.revoked_at)} · Last event: {formatTimestamp(item.last_event_at)}
                </div>
              </div>
            </div>
          ))}

          {legacyIds.length === 0 && revokedIds.length === 0 && (
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
              No previous tracking IDs. Regenerating creates a new primary ID while keeping the old one active during migration.
            </p>
          )}
        </div>

        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 text-xs text-slate-600 dark:text-slate-300">
          <strong>Zero-Downtime Migration Steps:</strong> (1) Regenerate ID → (2) Replace <code className="font-mono">data-site</code> (no second script needed) → (3) Deploy → (4) Confirm new ID traffic above → (5) Revoke previous ID once legacy traffic stops.
        </div>
      </div>

      </SetupOptions>
      <SetupOptions title="Allowed origins and manual setup">
      <div className="card card-pad">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="section-title mb-1">Allowed websites</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Both primary and legacy IDs enforce these exact origin rules, rate limits{!community && ', and monthly quotas'}.
            </p>
          </div>

          {canEditAllowlist && !editingSecurity && (
            <button type="button" onClick={() => setEditingSecurity(true)} className="btn-secondary btn-md">
              <Settings className="h-4 w-4" />
              Edit list
            </button>
          )}
        </div>

        <div className="space-y-4 max-w-2xl mb-6">
          {allowedOrigins.map((origin, index) => (
            <div key={index} className="flex gap-4">
              <input
                type="text"
                value={origin}
                disabled={!canEditAllowlist || !editingSecurity}
                onChange={(e) => {
                  const newOrigins = [...allowedOrigins];
                  newOrigins[index] = e.target.value;
                  setAllowedOrigins(newOrigins);
                }}
                className="input font-mono"
                placeholder="https://example.com"
              />
              {canEditAllowlist && editingSecurity && (
                <button
                  type="button"
                  onClick={() => setAllowedOrigins(allowedOrigins.filter((_, i) => i !== index))}
                  className="icon-btn self-start"
                  aria-label="Remove origin"
                >
                  <Trash2 className="h-5 w-5" />
                </button>
              )}
            </div>
          ))}

          {canEditAllowlist && editingSecurity && (
            <div className="flex flex-col sm:flex-row items-center gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setAllowedOrigins([...allowedOrigins, ''])}
                disabled={allowedOrigins.length >= originLimit}
                className="btn-secondary btn-md"
              >
                <Plus className="h-4 w-4" />
                Add website address
              </button>
              <button type="button" onClick={onSaveSecurity} disabled={saving} className="btn-primary btn-md">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Save list
              </button>
            </div>
          )}

          <div className="mt-4 flex items-center gap-3 p-4 bg-slate-50 dark:bg-slate-950/50 border border-slate-100 dark:border-slate-800 rounded-xl">
            {!originsError && (hasVerifiedOrigin || (canEditAllowlist && hasSavedOrigins)) ? (
              <CheckCircle className="h-5 w-5 text-green-500" />
            ) : (
              <AlertTriangle className="h-5 w-5 text-yellow-600 dark:text-yellow-500" />
            )}
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              {originsError ? 'Could not load origin rules. Refresh before editing.' :
                originsLoading ? 'Checking origin rules…' :
                verifiedOrigins.length ? 'Manage registered websites in step 1. Only verified origins can send browser events.' :
                editingSecurity ? 'Save to apply changes. Clearing the list removes the browser origin restriction.' :
                hasSavedOrigins ? 'Only the exact saved origins can send browser events. This does not verify ownership.' :
                'No allowlist saved. Register and verify a website in step 1 to restrict browser events.'}
            </p>
          </div>
        </div>

      </div>
      </SetupOptions>
      <SetupOptions title="Content Security Policy (CSP)">
        <div className="px-4 pb-4 space-y-3 text-xs">
          <p>Only needed if your website uses a Content Security Policy. Paste one policy value to add the tracker and API. Nothing is sent to WebPulse.</p>
          <p>For {activeMethodMeta.label}, allow scripts from <code className="break-all">{scriptOrigin}</code> and connections to <code className="break-all">{connectOrigin}</code>.</p>
          {snippetType === 'vanilla' && <p>The inline script also needs a nonce or hash. Use the CDN option to avoid inline code.</p>}
          <textarea className="input w-full font-mono text-xs" rows={3} aria-label="Existing Content Security Policy"
            placeholder="default-src 'self';" value={policyInput} onChange={event => setPolicyInput(event.target.value)} />
          {csp.error ? <p role="alert">{csp.error} Allow {scriptOrigin} for scripts and {connectOrigin} for connections.</p> : (
            <>
              <code className="block break-all">{csp.policy}</code>
              <CopyButton text={csp.policy} label="Copy CSP" size="sm" />
              <p>Review the result before updating your site’s CSP header. Keep any other rules your site needs.</p>
            </>
          )}
        </div>
      </SetupOptions>
      <SetupOptions title="Developer details and troubleshooting">
        <div className="px-4">
        {/* Individual Copy Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6 pt-6 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2 uppercase tracking-wider">Tracking ID</label>
            <div className="flex items-center justify-between gap-2 p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              <code className="text-xs font-semibold font-mono truncate">{activeTrackingId}</code>
              <CopyButton text={activeTrackingId} size="sm" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2 uppercase tracking-wider">CDN Script URL</label>
            <div className="flex items-center justify-between gap-2 p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              <code className="text-xs font-semibold font-mono truncate">{cdnUrl}</code>
              <CopyButton text={cdnUrl} size="sm" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2 uppercase tracking-wider">Tracking Endpoint (POST)</label>
            <div className="flex items-center justify-between gap-2 p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              <code className="text-xs font-semibold font-mono truncate">{eventsEndpoint}</code>
              <CopyButton text={eventsEndpoint} size="sm" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2 uppercase tracking-wider">Analytics Endpoint (GET)</label>
            <div className="flex items-center justify-between gap-2 p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              <code className="text-xs font-semibold font-mono truncate">{countEndpoint}</code>
              <CopyButton text={countEndpoint} size="sm" />
            </div>
          </div>
        </div>

        </div>
      <div className="card card-pad">
        <h2 className="section-title mb-3">Troubleshooting Checklist</h2>
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs text-slate-600 dark:text-slate-300">
          <li><strong>403 Origin / Unverified:</strong> Register and verify the exact protocol, host, and port.</li>
          <li><strong>403 Revoked ID:</strong> Update <code className="font-mono">data-site</code> to the active primary tracking ID.</li>
          <li><strong>CSP Blocked:</strong> Allow <code className="font-mono">{scriptOrigin}</code> in <code className="font-mono">script-src</code> and <code className="font-mono">{connectOrigin}</code> in <code className="font-mono">connect-src</code>.</li>
          <li><strong>Duplicate Events / StrictMode:</strong> Install only one script tag; the React/Vue/Next.js snippets guard against double mounts.</li>
          <li><strong>Ad Blockers / Extensions:</strong> Privacy blockers may block third-party requests—test in a clean profile or use server-side <code className="font-mono">wpk_*</code> events.</li>
          <li><strong>Stale Cache:</strong> Purge CDN/edge HTML cache after updating <code className="font-mono">data-site</code>.</li>
        </ul>
      </div>

      </SetupOptions>
      {/* Regenerate Confirmation Modal */}
      {showRegenModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
          <div className="card card-pad max-w-md w-full space-y-4">
            <h3 className="text-sm font-semibold">Regenerate Tracking ID?</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              This generates a new 256-bit <code className="font-mono">trk_*</code> ID as your primary tracking ID and preserves your current ID as an active legacy alias so existing installations keep working with zero downtime.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowRegenModal(false)} className="btn-secondary btn-sm">Cancel</button>
              <button type="button" onClick={handleRegenerateTrackingId} disabled={regenBusy} className="btn-primary btn-sm">
                {regenBusy ? 'Regenerating…' : 'Confirm Regenerate'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Revoke Legacy ID Confirmation Modal */}
      {revokeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
          <div className="card card-pad max-w-md w-full space-y-4">
            <h3 className="text-sm font-semibold text-rose-500">Revoke Previous Tracking ID?</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Ingestion from <code className="font-mono">{revokeTarget}</code> will be permanently blocked (HTTP 403), and this ID can never be reused. Historical analytics remain preserved.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRevokeTarget(null)} className="btn-secondary btn-sm">Cancel</button>
              <button type="button" onClick={handleRevokeLegacyId} disabled={revokeBusy} className="btn-primary btn-sm bg-rose-600 text-white hover:bg-rose-500">
                {revokeBusy ? 'Revoking…' : 'Revoke Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
