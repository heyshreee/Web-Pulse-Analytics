import { useState, useEffect, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CANONICAL_DOMAINS } from '@webpulse/constants';
import {
  AlertTriangle, Settings, Plus, Trash2, Eye, EyeOff,
  CheckCircle, Loader2, Globe, Binary, Cpu, BookOpen, Shield, ShieldOff, RefreshCw, KeyRound, Activity
} from 'lucide-react';
import { apiRequest } from '../../../utils/api';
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
  const cdnUrl = CANONICAL_DOMAINS.CDN_TRACKER_URL;
  const eventsEndpoint = trackingUrl ? trackingUrl.replace(/\/track\/[^/]+$/, '/track/events') : `${CANONICAL_DOMAINS.API}/api/v1/track/events`;
  const countEndpoint = trackingUrl ? trackingUrl.replace(/\/track\/[^/]+$/, '/analytics/count') : `${CANONICAL_DOMAINS.API}/api/v1/analytics/count`;
  const originLimit = usageStats?.limits?.origins_per_project ?? usageStats?.allowedOriginsLimit ?? 3;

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
    const data = await loadTrackingIds();
    setVerifyingInstall(false);
    if (!data?.registryAvailable) {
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
      showToast('New 256-bit tracking ID generated. Previous ID remains active for zero-downtime migration.', 'success');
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
      showToast('Origin registered. Complete DNS TXT or file verification.', 'success');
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

  const primaryMeta = trackingState?.primary;
  const legacyIds = trackingState?.legacyIds || [];
  const revokedIds = trackingState?.revokedIds || [];
  const migrationStatus = trackingState?.migrationStatus || 'primary_only';
  const migrationInfo = MIGRATION_LABELS[migrationStatus] || MIGRATION_LABELS.primary_only;
  const canEditAllowlist = !originsLoading && !originsError && verifiedOrigins.length === 0;
  const hasSavedOrigins = editingSecurity ? Boolean(project?.allowed_origins) : allowedOrigins.some(value => value.trim());
  const hasVerifiedOrigin = verifiedOrigins.some((o) => o.status === 'verified');
  const primaryReceiving = Boolean(primaryMeta?.last_event_at);
  const legacyReceiving = legacyIds.some((id) => Date.parse(id.last_event_at) >= Date.parse(primaryMeta?.created_at));

  return (
    <div className="space-y-3 font-sans">
      {/* 1. Installation Status */}
      <div className="wp-panel p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[var(--wp-text-primary)]" />
            <div>
              <h2 className="wp-title-card text-sm">Installation Status</h2>
              <p className="text-[11.5px] text-[var(--wp-text-muted)]">Real-time telemetry and origin readiness for this project.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleVerifyInstallation}
            disabled={verifyingInstall || trackingLoading || regenBusy}
            className="wp-btn wp-btn-secondary h-7 px-2.5 text-xs inline-flex items-center gap-1.5 self-start sm:self-auto"
          >
            {verifyingInstall ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Verify Installation
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <div className="p-3 rounded border border-[var(--wp-border-default)] bg-[var(--wp-bg-subtle)]">
            <div className="wp-label-section uppercase mb-1">Telemetry State</div>
            <div className="font-mono text-[var(--wp-text-primary)] flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${primaryReceiving ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              {trackingLoading ? 'Checking…' : !trackingState?.registryAvailable ? 'Verification unavailable' : primaryReceiving ? 'Current ID detected' : 'Waiting for current ID'}
            </div>
          </div>
          <div className="p-3 rounded border border-[var(--wp-border-default)] bg-[var(--wp-bg-subtle)]">
            <div className="wp-label-section uppercase mb-1">Last Event on Current ID</div>
            <div className="font-mono text-[var(--wp-text-primary)] truncate">
              {formatTimestamp(primaryMeta?.last_event_at)}
            </div>
          </div>
          <div className="p-3 rounded border border-[var(--wp-border-default)] bg-[var(--wp-bg-subtle)]">
            <div className="wp-label-section uppercase mb-1">Primary / Legacy Traffic</div>
            <div className="font-mono text-[var(--wp-text-primary)]">
              {primaryReceiving ? 'Current ID detected' : 'No primary events'}
              {legacyReceiving ? ' · Legacy ID detected since rotation' : ''}
            </div>
          </div>
          <div className="p-3 rounded border border-[var(--wp-border-default)] bg-[var(--wp-bg-subtle)]">
            <div className="wp-label-section uppercase mb-1">Origin Verification</div>
            <div className="font-mono text-[var(--wp-text-primary)]">
              {originsError ? 'Status unavailable' : originsLoading ? 'Checking…' :
                hasVerifiedOrigin ? 'Verified exact origin' : verifiedOrigins.length ? 'No verified origins' :
                hasSavedOrigins ? 'Allowlist saved' : 'No origins configured'}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Tracking ID Management */}
      <div className="wp-panel p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[var(--wp-text-primary)]" />
            <div>
              <h2 className="wp-title-card text-sm">Tracking ID Management</h2>
              <p className="text-[11.5px] text-[var(--wp-text-muted)]">
                Public 256-bit identifier used in browser snippets. Private <code className="font-mono">wpk_*</code> API keys belong exclusively server-side.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowRegenModal(true)}
            disabled={trackingLoading || !trackingState?.canRegenerate}
            className="wp-btn wp-btn-secondary h-7 px-2.5 text-xs inline-flex items-center gap-1.5 self-start sm:self-auto disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Regenerate Tracking ID
          </button>
        </div>

        <div className="p-3.5 rounded border border-[var(--wp-border-default)] bg-[var(--wp-bg-subtle)] space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className="wp-label-section uppercase">Current Primary Tracking ID</span>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono uppercase border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                  {activeTrackingId.length >= 40 ? '256-bit Active' : 'Legacy Format Active'}
                </span>
              </div>
              <code className="text-xs font-mono text-[var(--wp-text-primary)] break-all">
                {revealId ? activeTrackingId : maskTrackingId(activeTrackingId)}
              </code>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setRevealId((prev) => !prev)}
                className="wp-btn wp-btn-secondary h-7 px-2 text-xs inline-flex items-center gap-1"
                aria-label={revealId ? 'Hide tracking ID' : 'Reveal tracking ID'}
              >
                {revealId ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {revealId ? 'Hide' : 'Reveal'}
              </button>
              <CopyButton text={activeTrackingId} label="Copy ID" size="sm" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-[var(--wp-text-muted)] pt-2 border-t border-[var(--wp-border-subtle)]">
            <span>Created: {primaryMeta?.created_at ? formatTimestamp(primaryMeta.created_at) : '—'}</span>
            <span>Last event: {formatTimestamp(primaryMeta?.last_event_at)}</span>
            <span>Active legacy aliases: {legacyIds.length} / {trackingState?.maxLegacyAliases ?? 5}</span>
          </div>
        </div>
      </div>

      {/* 3, 4 & 5. Integration Method Selection, Personalized Snippets & Step-by-Step Guide */}
      <div className="wp-panel p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="wp-title-card text-sm mb-0.5">Integration Snippets</h2>
            <p className="text-[11.5px] text-[var(--wp-text-muted)]">
              Global CDN is recommended for websites and SPAs. Select a browser or server-side runtime below.
            </p>
          </div>
          <Link
            to="/api"
            className="wp-btn wp-btn-secondary h-7 px-2.5 text-xs self-start sm:self-auto inline-flex items-center gap-1.5"
          >
            <BookOpen className="h-3.5 w-3.5" />
            Full API Reference
          </Link>
        </div>

        {/* Browser vs Server-Side Category Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-5">
          {[
            { id: 'browser', type: 'cdn', icon: <Globe className="h-4 w-4" />, title: 'Browser (CDN Recommended)', desc: 'CDN, HTML, Vanilla JS, React, Next.js, Vue', active: isBrowserMethod },
            { id: 'backend', type: 'node', icon: <Binary className="h-4 w-4" />, title: 'Server-Side (Private wpk_*)', desc: 'Node.js, PHP, Python backend events', active: ['node', 'php', 'python'].includes(snippetType) },
            { id: 'direct', type: 'curl', icon: <Cpu className="h-4 w-4" />, title: 'Direct REST & cURL', desc: 'Headless endpoints & verification', active: ['curl', 'api'].includes(snippetType) }
          ].map((platform) => (
            <button
              key={platform.id}
              type="button"
              onClick={() => setSnippetType(platform.type)}
              className={`p-3 rounded-lg border text-left flex items-start gap-2.5 transition-colors ${
                platform.active
                  ? 'border-[var(--wp-border-strong)] bg-[var(--wp-bg-active)]'
                  : 'border-[var(--wp-border-default)] bg-[var(--wp-bg-surface)] hover:border-[var(--wp-border-strong)] hover:bg-[var(--wp-bg-hover)]'
              }`}
            >
              <div className={`p-1.5 rounded border ${platform.active ? 'border-[var(--wp-border-strong)] bg-[var(--wp-bg-surface)] text-[var(--wp-text-primary)]' : 'border-[var(--wp-border-subtle)] bg-[var(--wp-bg-subtle)] text-[var(--wp-text-muted)]'}`}>
                {platform.icon}
              </div>
              <div>
                <h3 className="wp-title-card text-xs mb-0.5">{platform.title}</h3>
                <p className="text-[11px] font-mono text-[var(--wp-text-muted)]">{platform.desc}</p>
              </div>
            </button>
          ))}
        </div>

        {/* Individual Copy Controls: Tracking ID, CDN URL, Tracking Endpoint, Analytics Endpoint */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5 mb-5 pt-4 border-t border-[var(--wp-border-subtle)]">
          <div>
            <label className="wp-label-section uppercase block mb-1">Tracking ID</label>
            <div className="flex items-center justify-between gap-2 p-2 bg-[var(--wp-bg-subtle)] border border-[var(--wp-border-default)] rounded">
              <code className="text-xs text-[var(--wp-text-primary)] font-mono truncate">{activeTrackingId}</code>
              <CopyButton text={activeTrackingId} size="sm" />
            </div>
          </div>
          <div>
            <label className="wp-label-section uppercase block mb-1">CDN Script URL</label>
            <div className="flex items-center justify-between gap-2 p-2 bg-[var(--wp-bg-subtle)] border border-[var(--wp-border-default)] rounded">
              <code className="text-xs text-[var(--wp-text-primary)] font-mono truncate">{cdnUrl}</code>
              <CopyButton text={cdnUrl} size="sm" />
            </div>
          </div>
          <div>
            <label className="wp-label-section uppercase block mb-1">Tracking Endpoint (POST)</label>
            <div className="flex items-center justify-between gap-2 p-2 bg-[var(--wp-bg-subtle)] border border-[var(--wp-border-default)] rounded">
              <code className="text-xs text-[var(--wp-text-primary)] font-mono truncate">{eventsEndpoint}</code>
              <CopyButton text={eventsEndpoint} size="sm" />
            </div>
          </div>
          <div>
            <label className="wp-label-section uppercase block mb-1">Analytics Endpoint (GET)</label>
            <div className="flex items-center justify-between gap-2 p-2 bg-[var(--wp-bg-subtle)] border border-[var(--wp-border-default)] rounded">
              <code className="text-xs text-[var(--wp-text-primary)] font-mono truncate">{countEndpoint}</code>
              <CopyButton text={countEndpoint} size="sm" />
            </div>
          </div>
        </div>

        {/* Framework Selectors */}
        <div className="flex flex-wrap items-center gap-1.5 mb-3.5 border-t border-[var(--wp-border-subtle)] pt-4">
          {(isBrowserMethod ? BROWSER_METHODS : SERVER_METHODS).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSnippetType(opt.id)}
              className={`h-6 px-2.5 rounded text-[11px] font-mono transition-colors ${
                snippetType === opt.id
                  ? 'bg-[var(--wp-bg-active)] text-[var(--wp-text-primary)] font-medium border border-[var(--wp-border-strong)]'
                  : 'border border-[var(--wp-border-subtle)] bg-[var(--wp-bg-surface)] text-[var(--wp-text-secondary)] hover:text-[var(--wp-text-primary)] hover:bg-[var(--wp-bg-hover)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Personalized Code Snippet */}
        <div className="rounded-md overflow-hidden border border-[var(--wp-border-default)] bg-[var(--wp-bg-canvas)] mb-5">
          <div className="wp-panel-header">
            <span className="text-[10px] font-medium text-ink-muted font-mono uppercase tracking-widest">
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
              fontSize: '12.5px',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
              lineHeight: '1.5',
              maxHeight: '420px'
            }}
            wrapLongLines={true}
          >
            {activeSnippet}
          </SyntaxHighlighter>
        </div>

        {/* Step-by-step How to Integrate Guide */}
        <div className="border-t border-[var(--wp-border-subtle)] pt-5">
          <h3 className="wp-title-card text-xs uppercase tracking-wider mb-3">How to Integrate WebPulse (Step-by-Step)</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs text-[var(--wp-text-secondary)]">
            <div className="p-3 rounded border border-[var(--wp-border-subtle)] bg-[var(--wp-bg-subtle)]">
              <strong className="text-[var(--wp-text-primary)] block mb-1">1. Configure your domain</strong>
              Add exact origins (protocol + hostname + port, e.g. <code className="font-mono">https://app.example.com</code>) below and verify via DNS TXT or <code className="font-mono">.well-known</code> file. Register dev and prod origins separately.
            </div>
            <div className="p-3 rounded border border-[var(--wp-border-subtle)] bg-[var(--wp-bg-subtle)]">
              <strong className="text-[var(--wp-text-primary)] block mb-1">2. Understand your tracking ID</strong>
              <code className="font-mono">trk_*</code> IDs are public browser identifiers visible in DevTools. Never embed private <code className="font-mono">wpk_*</code> API keys in client code.
            </div>
            <div className="p-3 rounded border border-[var(--wp-border-subtle)] bg-[var(--wp-bg-subtle)]">
              <strong className="text-[var(--wp-text-primary)] block mb-1">3. Choose & install once ({activeMethodMeta.label})</strong>
              Install only one integration in <code className="font-mono">{activeMethodMeta.file}</code>. The CDN SDK handles initial pageviews, SPA routes, and Strict Mode deduplication automatically.
            </div>
            <div className="p-3 rounded border border-[var(--wp-border-subtle)] bg-[var(--wp-bg-subtle)]">
              <strong className="text-[var(--wp-text-primary)] block mb-1">4. Deploy & verify in DevTools</strong>
              Rebuild and deploy, clear stale CDN caches, then check the Network tab for <code className="font-mono">tracker.js</code> (200) and <code className="font-mono">POST /api/v1/track/events</code> (200) or click <strong>Verify Installation</strong> above.
            </div>
          </div>
        </div>
      </div>

      {/* 8. Previous Tracking IDs & Migration Management */}
      <div className="wp-panel p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="wp-title-card text-sm mb-0.5">Previous Tracking IDs & Migration</h2>
            <p className="text-[11.5px] text-[var(--wp-text-muted)]">
              <strong className="text-[var(--wp-text-primary)]">{migrationInfo.title}:</strong> {migrationInfo.desc}
            </p>
          </div>
          <button
            type="button"
            onClick={loadTrackingIds}
            disabled={trackingLoading}
            className="wp-btn wp-btn-secondary h-7 px-2.5 text-xs inline-flex items-center gap-1.5 self-start sm:self-auto"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${trackingLoading ? 'animate-spin' : ''}`} />
            Refresh Status
          </button>
        </div>

        <div className="space-y-2 mb-4">
          {legacyIds.map((item) => (
            <div key={item.id || item.tracking_id} className="p-3 rounded border border-[var(--wp-border-default)] bg-[var(--wp-bg-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <code className="font-mono text-[var(--wp-text-primary)] truncate">{item.tracking_id}</code>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono uppercase border border-amber-500/30 bg-amber-500/10 text-amber-400">
                    Legacy Active
                  </span>
                </div>
                <div className="text-[11px] font-mono text-[var(--wp-text-muted)]">
                  Created: {formatTimestamp(item.created_at)} · Last event: {formatTimestamp(item.last_event_at)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRevokeTarget(item.tracking_id)}
                className="wp-btn wp-btn-secondary h-7 px-2.5 text-xs text-rose-400 border-rose-500/30 hover:bg-rose-500/10 shrink-0"
              >
                Revoke Previous ID
              </button>
            </div>
          ))}

          {revokedIds.map((item) => (
            <div key={item.id || item.tracking_id} className="p-3 rounded border border-[var(--wp-border-subtle)] bg-[var(--wp-bg-canvas)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs opacity-75">
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <code className="font-mono text-[var(--wp-text-muted)] line-through truncate">{item.tracking_id}</code>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono uppercase border border-[var(--wp-border-default)] text-[var(--wp-text-muted)]">
                    Revoked
                  </span>
                </div>
                <div className="text-[11px] font-mono text-[var(--wp-text-muted)]">
                  Revoked: {formatTimestamp(item.revoked_at)} · Last event: {formatTimestamp(item.last_event_at)}
                </div>
              </div>
            </div>
          ))}

          {legacyIds.length === 0 && revokedIds.length === 0 && (
            <p className="text-xs font-mono text-[var(--wp-text-muted)]">
              No previous tracking IDs. Regenerating creates a new primary ID while keeping the old one active during migration.
            </p>
          )}
        </div>

        <div className="p-3 rounded border border-[var(--wp-border-subtle)] bg-[var(--wp-bg-subtle)] text-[11.5px] text-[var(--wp-text-secondary)]">
          <strong>Zero-Downtime Migration Steps:</strong> (1) Regenerate ID → (2) Replace <code className="font-mono">data-site</code> in your app (no second script needed) → (3) Deploy → (4) Confirm new ID traffic above → (5) Revoke previous ID once legacy traffic stops.
        </div>
      </div>

      {/* 7. Security Engine & CSP Guidance */}
      <div className="wp-panel p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="wp-title-card text-sm mb-0.5">Allowed Origins & Content Security Policy (CSP)</h2>
            <p className="text-[11.5px] text-[var(--wp-text-muted)]">
              Both primary and active legacy IDs enforce these exact origin rules, rate limits, and monthly quotas.
            </p>
          </div>

          {canEditAllowlist && !editingSecurity && (
            <button
              type="button"
              onClick={() => setEditingSecurity(true)}
              className="wp-btn wp-btn-secondary h-7 px-2.5 text-xs inline-flex items-center gap-1.5 self-start sm:self-auto"
            >
              <Settings className="h-3.5 w-3.5" />
              Edit Origins
            </button>
          )}
        </div>

        <div className="p-3 rounded border border-[var(--wp-border-default)] bg-[var(--wp-bg-canvas)] mb-4">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="wp-label-section uppercase">Recommended CSP Directives</span>
            <CopyButton
              text={`script-src 'self' ${CANONICAL_DOMAINS.CDN}; connect-src 'self' ${CANONICAL_DOMAINS.API};`}
              label="Copy CSP"
              size="sm"
            />
          </div>
          <code className="text-[11.5px] font-mono text-[var(--wp-text-primary)] break-all">
            script-src &apos;self&apos; {CANONICAL_DOMAINS.CDN}; connect-src &apos;self&apos; {CANONICAL_DOMAINS.API};
          </code>
          <p className="text-[11px] text-[var(--wp-text-muted)] mt-1.5">
            Origin checks protect browser ingestion from unauthorized domains, but cannot authenticate non-browser scripts—use private <code className="font-mono">wpk_*</code> API keys for server-side ingestion.
          </p>
        </div>

        <div className="space-y-3 max-w-2xl">
          {allowedOrigins.map((origin, index) => (
            <div key={index} className="flex gap-2">
              <input
                type="text"
                value={origin}
                disabled={!canEditAllowlist || !editingSecurity}
                onChange={(e) => {
                  const newOrigins = [...allowedOrigins];
                  newOrigins[index] = e.target.value;
                  setAllowedOrigins(newOrigins);
                }}
                className="input font-mono text-xs h-8"
                placeholder="https://example.com"
              />
              {canEditAllowlist && editingSecurity && (
                <button
                  type="button"
                  onClick={() => {
                    const newOrigins = allowedOrigins.filter((_, i) => i !== index);
                    setAllowedOrigins(newOrigins);
                  }}
                  className="wp-btn wp-btn-secondary h-8 w-8 p-0 flex items-center justify-center shrink-0"
                  aria-label="Remove origin"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}

          {canEditAllowlist && editingSecurity && (
            <div className="flex flex-col sm:flex-row items-center gap-2 pt-3 border-t border-[var(--wp-border-subtle)]">
              <button
                type="button"
                onClick={() => setAllowedOrigins([...allowedOrigins, ''])}
                disabled={allowedOrigins.length >= (usageStats?.allowedOriginsLimit || 1)}
                className="wp-btn wp-btn-secondary h-7 px-3 text-xs gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Domain
              </button>
              <button
                type="button"
                onClick={onSaveSecurity}
                disabled={saving}
                className="wp-btn wp-btn-primary h-7 px-3 text-xs gap-1.5"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                Save Configuration
              </button>
            </div>
          )}

          {allowedOrigins.length >= (usageStats?.allowedOriginsLimit || 1) && (
            <div className="flex items-center gap-2 p-2.5 bg-amber-500/10 border border-amber-500/20 rounded mt-3">
              <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
              <p className="text-xs text-amber-500 font-mono">
                Limit reached: Your {usageStats?.plan || 'current'} plan allows a maximum of {usageStats?.allowedOriginsLimit || 1} allowed domains.
              </p>
            </div>
          )}

          <div className="mt-4 flex items-center gap-2 p-3 bg-subtle border border-line rounded text-xs text-ink-secondary">
            {!originsError && (hasVerifiedOrigin || (canEditAllowlist && hasSavedOrigins)) ? (
              <CheckCircle className="h-4 w-4 text-emerald-500 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
            )}
            <p>
              {originsError ? 'Could not load origin rules. Refresh before editing.' :
                originsLoading ? 'Checking origin rules…' :
                verifiedOrigins.length ? 'Manage registered origins below. Only verified origins can send browser events.' :
                editingSecurity ? 'Save to apply changes. Clearing the list removes the browser origin restriction.' :
                hasSavedOrigins ? 'Only the exact saved origins can send browser events. This does not verify ownership.' :
                'No allowlist saved. Register and verify an origin below to restrict browser events.'}
            </p>
          </div>
        </div>
      </div>

      {/* Verified Origins Management */}
      <div className="wp-panel p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-sm font-medium text-ink mb-1">
              Verified Origins ({verifiedOrigins.length} / {originLimit})
            </h2>
            <p className="text-xs text-ink-muted">
              Registering an origin replaces the manual list. Pending and blocked origins cannot send browser events.
            </p>
          </div>
          <button
            type="button"
            onClick={loadVerifiedOrigins}
            disabled={originsLoading}
            className="btn-secondary h-7 px-2.5 text-xs inline-flex items-center gap-1.5 self-start"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${originsLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <form onSubmit={handleAddVerifiedOrigin} className="flex flex-col sm:flex-row gap-2 mb-4">
          <input
            type="url"
            value={newOrigin}
            onChange={(e) => setNewOrigin(e.target.value)}
            placeholder="https://example.com"
            disabled={verifiedOrigins.length >= originLimit}
            className="input font-mono text-xs h-8 flex-1"
            required
          />
          <select
            value={verifyMethod}
            onChange={(e) => setVerifyMethod(e.target.value)}
            className="input font-mono text-xs h-8 sm:w-36"
          >
            <option value="dns_txt">DNS TXT</option>
            <option value="file">Verification File</option>
          </select>
          <button
            type="submit"
            disabled={originActionId === 'add' || verifiedOrigins.length >= originLimit}
            className="btn-primary h-8 px-3 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {originActionId === 'add' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            Add Origin
          </button>
        </form>

        <div className="space-y-2.5">
          {verifiedOrigins.map((item) => (
            <div key={item.id} className="p-3 rounded border border-line bg-subtle space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-mono">
                  <span className="text-ink font-medium">{item.origin}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] uppercase border ${
                      item.status === 'verified'
                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                        : item.status === 'blocked'
                          ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                          : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {item.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => handleVerifyOrigin(item.id, item.verification_method || 'dns_txt')}
                      disabled={originActionId === item.id}
                      className="btn-primary h-6 px-2 text-[11px]"
                    >
                      {originActionId === item.id ? 'Verifying…' : 'Verify'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleToggleBlockOrigin(item.id, item.status !== 'blocked')}
                    disabled={originActionId === item.id}
                    className="btn-secondary h-6 px-2 text-[11px] inline-flex items-center gap-1"
                  >
                    {item.status === 'blocked' ? <Shield className="h-3 w-3" /> : <ShieldOff className="h-3 w-3" />}
                    {item.status === 'blocked' ? 'Unblock' : 'Block'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteVerifiedOrigin(item.id)}
                    disabled={originActionId === item.id}
                    className="p-1 text-ink-muted hover:text-rose-400"
                    title="Remove origin"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              {item.status === 'pending' && item.instructions && (
                <div className="text-[11px] font-mono text-ink-muted bg-black/30 p-2 rounded border border-line/60 space-y-1">
                  {item.verification_method === 'file' ? (
                    <div className="break-all">
                      <div>Publish a plain text file at {item.instructions.file.url}</div>
                      <div>File contents <code>{item.instructions.file.content}</code></div>
                    </div>
                  ) : (
                    <div className="break-all">DNS TXT {item.instructions.dns_txt.host} → {item.instructions.dns_txt.value}</div>
                  )}
                </div>
              )}
            </div>
          ))}
          {verifiedOrigins.length === 0 && !originsLoading && (
            <p className="text-xs font-mono text-ink-muted">No origins registered yet.</p>
          )}
        </div>
      </div>

      {/* 9. Troubleshooting */}
      <div className="wp-panel p-5">
        <h2 className="wp-title-card text-sm mb-3">Troubleshooting Checklist</h2>
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-[var(--wp-text-secondary)]">
          <li><strong>403 Origin / Unverified:</strong> Register and verify the exact protocol, host, and port.</li>
          <li><strong>403 Revoked ID:</strong> Update <code className="font-mono">data-site</code> to the active primary tracking ID.</li>
          <li><strong>CSP Blocked:</strong> Allow <code className="font-mono">{CANONICAL_DOMAINS.CDN}</code> in <code className="font-mono">script-src</code> and <code className="font-mono">{CANONICAL_DOMAINS.API}</code> in <code className="font-mono">connect-src</code>.</li>
          <li><strong>Duplicate Events / StrictMode:</strong> Install only one script tag; the React/Vue/Next.js snippets guard against double mounts.</li>
          <li><strong>Ad Blockers / Extensions:</strong> Privacy blockers may block third-party requests in DevTools—test in a clean profile or use server-side <code className="font-mono">wpk_*</code> events.</li>
          <li><strong>Stale Cache:</strong> Purge CDN/edge HTML cache after updating <code className="font-mono">data-site</code> so older pages stop sending legacy IDs.</li>
        </ul>
      </div>

      {/* Regenerate Confirmation Modal */}
      {showRegenModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
          <div className="wp-panel max-w-md w-full p-5 space-y-4">
            <h3 className="wp-title-card text-sm">Regenerate Tracking ID?</h3>
            <p className="text-xs text-[var(--wp-text-secondary)] leading-relaxed">
              This generates a new 256-bit <code className="font-mono">trk_*</code> ID as your primary tracking ID and preserves your current ID as an active legacy alias so existing installations keep working with zero downtime.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowRegenModal(false)} className="wp-btn wp-btn-secondary h-8 px-3 text-xs">
                Cancel
              </button>
              <button type="button" onClick={handleRegenerateTrackingId} disabled={regenBusy} className="wp-btn wp-btn-primary h-8 px-3 text-xs">
                {regenBusy ? 'Regenerating…' : 'Confirm Regenerate'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Revoke Legacy ID Confirmation Modal */}
      {revokeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
          <div className="wp-panel max-w-md w-full p-5 space-y-4">
            <h3 className="wp-title-card text-sm text-rose-400">Revoke Previous Tracking ID?</h3>
            <p className="text-xs text-[var(--wp-text-secondary)] leading-relaxed">
              Ingestion from <code className="font-mono">{revokeTarget}</code> will be permanently blocked (HTTP 403), and this ID can never be reused. Historical analytics remain preserved.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRevokeTarget(null)} className="wp-btn wp-btn-secondary h-8 px-3 text-xs">
                Cancel
              </button>
              <button type="button" onClick={handleRevokeLegacyId} disabled={revokeBusy} className="wp-btn h-8 px-3 text-xs bg-rose-600 text-white hover:bg-rose-500">
                {revokeBusy ? 'Revoking…' : 'Revoke Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
