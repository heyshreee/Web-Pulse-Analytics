import ProjectLoadError from '../components/ProjectLoadError';
import { lazy, Suspense } from 'react';
import { useState, useEffect } from 'react';
import { useParams, useNavigate, useOutletContext } from 'react-router-dom';
import { apiRequest, getApiUrl } from '../utils/api';
import { useToast } from '../context/ToastContext';

// Hooks
import useProjectData from '../hooks/useProjectData';
import useProjectSocket from '../hooks/useProjectSocket';

// Utilities
import { getSnippets, getSnippetLanguage } from '../utils/snippetGenerator';

// Components
import ProjectHeader from '../components/project/ProjectHeader';
import ProjectTabs from '../components/project/ProjectTabs';

// Tabs
const OverviewTab = lazy(() => import('../components/project/tabs/OverviewTab'));
const AnalyticsTab = lazy(() => import('../components/project/tabs/AnalyticsTab'));
const IntegrationTab = lazy(() => import('../components/project/tabs/IntegrationTab'));
const SettingsTab = lazy(() => import('../components/project/tabs/SettingsTab'));

// Modals
import DeleteModal from '../components/project/modals/DeleteModal';
import DisableModal from '../components/project/modals/DisableModal';
import ShareModal from '../components/project/modals/ShareModal';
import PagesModal from '../components/project/modals/PagesModal';
import ActivityModal from '../components/project/modals/ActivityModal';

export default function ProjectDetail() {
  const { idOrName } = useParams();
  return <ProjectView key={idOrName} />;
}

function ProjectView() {
  const { idOrName, tab } = useParams();
  const navigate = useNavigate();
  const { user, loadUser, usageStats, setIsPageLoading } = useOutletContext();
  const { showToast } = useToast();

  // Tab State
  const [requestedTab, setActiveTab] = useState(tab || 'overview');
  const [snippetType, setSnippetType] = useState('cdn');

  // Time Range Management
  const [timeRange, setTimeRange] = useState('7d');

  // Custom Data Hook
  const {
    projectError, statsError, loadData, project, updateTrackingId, stats, overviewStats, loading, loadingChart, saving, deleting,
    projectName, setProjectName, allowedOrigins, setAllowedOrigins,
    targetUrl, setTargetUrl, isActive, timezone, setTimezone,
    notifications, setNotifications, shareToken, setShareToken,
    loadStats, handleSaveSettings, handleDelete
   } = useProjectData(idOrName, timeRange);
  const shared = project?.isOwner === false;
  const activeTab = shared && !['overview', 'analytics'].includes(requestedTab) ? 'overview' : requestedTab;

  // WebSocket Hook
  useProjectSocket(project?.id, loadStats, usageStats?.limits?.dashboard_refresh_seconds);

  // Modal Visibility States
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showDisableModal, setShowDisableModal] = useState(false);
  const [showActivityModal, setShowActivityModal] = useState(false);
  const [showPagesModal, setShowPagesModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [editingSecurity, setEditingSecurity] = useState(false);
  const [editing, setEditing] = useState(false);

  // Modal Data States
  const [activityData, setActivityData] = useState([]);
  const [pagesData, setPagesData] = useState([]);
  const [loadingModalData, setLoadingModalData] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');

  // Sync tab with URL
  useEffect(() => {
    if (tab) setActiveTab(tab);
  }, [tab]);

  useEffect(() => {
    if (!loading) {
      setIsPageLoading?.(false);
    }
  }, [loading, setIsPageLoading]);

  // Derived Values
  const trackingId = project?.tracking_id;
  
  // Construct absolute tracking URL
  const getAbsoluteTrackingUrl = () => {
    if (!project) return '';
    const apiUrl = getApiUrl();
    
    // If it's a relative path, use the current origin
    if (apiUrl.startsWith('/')) {
      return `${window.location.protocol}//${window.location.host}${apiUrl}/track/${trackingId}`;
    }
    
    // If it's already an absolute URL (typical for production/remote API)
    return `${apiUrl}/track/${trackingId}`;
  };

  const trackingUrl = getAbsoluteTrackingUrl();
  const scriptUrl = trackingUrl ? `${trackingUrl}/script.js` : '';

  const snippets = project ? getSnippets({ trackingId, trackingUrl, user, project }) : {};
  const activeSnippet = snippets[snippetType] || '';
  const snippetLanguage = getSnippetLanguage(snippetType);

  // Handlers
  const handleTabChange = (newTab) => {
    setActiveTab(newTab);
    navigate(`/dashboard/projects/${idOrName}/${newTab}`);
  };

  const handleRefresh = () => {
    loadStats(project?.id, true);
  };

  const handleShowActivity = async () => {
    setShowActivityModal(true);
    setLoadingModalData(true);
    try {
      const data = await apiRequest(`/analytics/projects/${project.id}/activity?range=${timeRange}`);
      setActivityData(data);
    } catch (err) {
      showToast('Failed to load activity', 'error');
    } finally {
      setLoadingModalData(false);
    }
  };

  const handleShowPages = async () => {
    setShowPagesModal(true);
    setLoadingModalData(true);
    try {
      const data = await apiRequest(`/analytics/projects/${project.id}/pages?range=${timeRange}`);
      setPagesData(data);
    } catch (err) {
      showToast('Failed to load pages', 'error');
    } finally {
      setLoadingModalData(false);
    }
  };

  const [shareBusy, setShareBusy] = useState(false);

  const handleDisableSharing = async () => {
    if (shareBusy) return;
    setShareBusy(true);
    try {
      await apiRequest(`/projects/${project.id}/share-token`, { method: 'DELETE' });
      setShareToken(null);
      showToast('Sharing disabled', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to disable sharing', 'error');
    } finally {
      setShareBusy(false);
    }
  };

  const handleGenerateLink = async () => {
    if (shareBusy) return;
    setShareBusy(true);
    try {
      const data = await apiRequest(`/projects/${project.id}/share-token`, { method: 'POST' });
      setShareToken(data.share_token);
      showToast('New link generated', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to generate link', 'error');
    } finally {
      setShareBusy(false);
    }
  };

  const handleToggleActiveWrapper = async () => {
    if (isActive && !showDisableModal) {
      setShowDisableModal(true);
      return;
    }
    const result = await handleSaveSettings({ isActive: !isActive });
    if (result) {
      setShowDisableModal(false);
    }
  };

  const onSaveSecurity = async () => {
    if (await handleSaveSettings({ allowedOrigins })) setEditingSecurity(false);
  };

  const handleSaveSettingsWrapper = async () => {
    const success = await handleSaveSettings();
    if (success) {
      setEditing(false);
      if (success.name !== project.name && idOrName === project.name) {
        navigate('/dashboard/projects/' + encodeURIComponent(success.name) + '/settings', { replace: true });
      }
    }
  };

  const onDeleteConfirm = async (name) => {
    const success = await handleDelete(name, loadUser);
    if (success) {
      setShowDeleteModal(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-3 font-sans animate-pulse">
        {/* Single-Row Studio Toolbar / Breadcrumb Skeleton */}
        <div className="flex justify-between items-center h-8">
          <div className="flex items-center gap-2">
            <div className="h-4 w-16 bg-[var(--wp-border-default)] rounded" />
            <span className="text-[var(--wp-border-strong)] text-xs select-none">/</span>
            <div className="h-4 w-32 bg-[var(--wp-border-default)] rounded" />
            <div className="h-5 w-20 bg-[var(--wp-border-subtle)] rounded hidden sm:block" />
            <div className="h-5 w-28 bg-[var(--wp-border-subtle)] rounded hidden md:block" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-7 w-20 bg-[var(--wp-border-default)] rounded" />
          </div>
        </div>

        {/* Tab Strip Skeleton */}
        <div className="inline-flex items-center gap-1 p-0.5 rounded-md border border-[var(--wp-border-default)] bg-[var(--wp-bg-surface)] text-xs mb-1">
          {['Overview', 'Analytics', 'Integration', 'Settings'].map((tabLabel, idx) => (
            <div key={idx} className={`h-6 w-16 rounded ${idx === 0 ? 'bg-[var(--wp-border-default)]' : 'bg-[var(--wp-border-subtle)]/40'}`} />
          ))}
        </div>

        {/* Unified 4-Column KPI Bar Skeleton (Normal Dashboard Loader) */}
        <div className="wp-panel min-h-[82px] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--wp-border-default)] bg-[var(--wp-bg-surface)]">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="p-3.5 space-y-2">
              <div className="h-3 w-20 bg-[var(--wp-border-subtle)] rounded" />
              <div className="h-6 w-24 bg-[var(--wp-border-default)] rounded" />
              <div className="h-2.5 w-32 bg-[var(--wp-border-subtle)] rounded" />
            </div>
          ))}
        </div>

        {/* Studio Split Workspace Skeleton (Normal Dashboard Loader) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-[460px]">
          <div className="lg:col-span-7 wp-panel flex flex-col bg-[var(--wp-bg-surface)]">
            <div className="wp-panel-header">
              <div className="h-3.5 w-28 bg-[var(--wp-border-subtle)] rounded" />
              <div className="h-3 w-20 bg-[var(--wp-border-subtle)] rounded" />
            </div>
            <div className="wp-studio-canvas flex-1 min-h-[380px] p-4 flex items-center justify-center">
              <div className="w-full h-full bg-[var(--wp-border-subtle)]/30 rounded" />
            </div>
          </div>
          <div className="lg:col-span-5 wp-panel flex flex-col bg-[var(--wp-bg-surface)]">
            <div className="wp-panel-header">
              <div className="h-3.5 w-24 bg-[var(--wp-border-subtle)] rounded" />
              <div className="h-3 w-16 bg-[var(--wp-border-subtle)] rounded" />
            </div>
            <div className="wp-studio-canvas flex-1 min-h-[380px] p-4 flex items-center justify-center">
              <div className="w-40 h-40 rounded-full border border-[var(--wp-border-default)]" />
            </div>
          </div>
        </div>
      </div>
    );
  }
  if (projectError && ![403, 404].includes(projectError.status)) {
    return <ProjectLoadError error={projectError} onRetry={loadData} />;
  }

  if (!project) return (
    <div className="flex h-96 items-center justify-center text-center text-ink-muted text-sm font-mono">
      Project not found or access denied.
    </div>
  );

  return (
    <div className="space-y-3 font-sans">
      <ProjectHeader 
        project={project} 
        onShowShare={() => setShowShareModal(true)} 
      />

      <ProjectTabs
        shared={shared}
        activeTab={activeTab} 
        onTabChange={handleTabChange} 
      />

      {statsError && ['overview', 'analytics'].includes(activeTab) && (
        <ProjectLoadError error={statsError} onRetry={handleRefresh} />
      )}

      <Suspense fallback={<div role="status">Loading...</div>}>
      {activeTab === 'overview' && (!statsError || stats) && (
        <OverviewTab 
          stats={stats}
          overviewStats={overviewStats}
          loadingChart={loadingChart}
          timeRange={timeRange}
          setTimeRange={setTimeRange}
          onShowActivity={handleShowActivity}
          onShowPages={handleShowPages}
          onRefresh={handleRefresh}
        />
      )}

      {activeTab === 'analytics' && (!statsError || stats) && (
        <AnalyticsTab 
          overviewStats={overviewStats}
          loadingChart={loadingChart}
          timeRange={timeRange}
          setTimeRange={setTimeRange}
          onViewAllPages={handleShowPages}
          onRefresh={handleRefresh}
        />
      )}

      {activeTab === 'integration' && (
        <IntegrationTab
          key={project.id}
          onTrackingIdLoaded={updateTrackingId}
          project={project}
          trackingId={trackingId}
          onTrackingIdRegenerated={(nextId) => {
            updateTrackingId(project.id, nextId);
            loadStats(project?.id, true);
          }}
          snippetType={snippetType}
          setSnippetType={setSnippetType}
          activeSnippet={activeSnippet}
          snippetLanguage={snippetLanguage}
          trackingUrl={trackingUrl}
          scriptUrl={scriptUrl}
          allowedOrigins={allowedOrigins}
          setAllowedOrigins={setAllowedOrigins}
          editingSecurity={editingSecurity}
          setEditingSecurity={setEditingSecurity}
          saving={saving}
          usageStats={usageStats}
          onSaveSecurity={onSaveSecurity}
        />
      )}

      {activeTab === 'settings' && (
        <SettingsTab 
          project={project}
          projectName={projectName}
          setProjectName={setProjectName}
          targetUrl={targetUrl}
          setTargetUrl={setTargetUrl}
          isActive={isActive}
          onToggleActive={handleToggleActiveWrapper}
          onDelete={() => setShowDeleteModal(true)}
          onSave={handleSaveSettingsWrapper}
          saving={saving}
          timezone={timezone}
          setTimezone={setTimezone}
          notifications={notifications}
          setNotifications={setNotifications}
          editing={editing}
          setEditing={setEditing}
        />
      )}

      </Suspense>

      {/* Modals Orchestration */}
      <DeleteModal 
        isOpen={showDeleteModal} 
        onClose={() => setShowDeleteModal(false)} 
        onDelete={onDeleteConfirm}
        projectName={project.name}
        deleting={deleting}
        deleteConfirmation={deleteConfirmation}
        setDeleteConfirmation={setDeleteConfirmation}
      />

      <DisableModal 
        isOpen={showDisableModal} 
        onClose={() => setShowDisableModal(false)} 
        onToggleActive={handleToggleActiveWrapper}
        projectName={project.name}
      />

      <ShareModal 
        isOpen={showShareModal} 
        onClose={() => setShowShareModal(false)}
        busy={shareBusy}
        shareToken={shareToken}
        onDisableSharing={handleDisableSharing}
        onGenerateLink={handleGenerateLink}
      />

      <PagesModal 
        isOpen={showPagesModal} 
        onClose={() => setShowPagesModal(false)}
        loading={loadingModalData}
        pagesData={pagesData}
      />

      <ActivityModal 
        isOpen={showActivityModal} 
        onClose={() => setShowActivityModal(false)}
        loading={loadingModalData}
        activityData={activityData}
      />
    </div>
  );
}
