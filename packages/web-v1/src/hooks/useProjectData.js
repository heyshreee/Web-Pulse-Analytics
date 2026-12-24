import { projectSlug, nameHint } from '../utils/projectName';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../utils/api';
import { useToast } from '../context/ToastContext';

export default function useProjectData(idOrName, timeRange) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  
  const [project, setProject] = useState(null);
  const updateTrackingId = useCallback((projectId, trackingId) => {
    setProject(current => {
      if (!current || current.id !== projectId || current.tracking_id === trackingId) return current;
      return { ...current, tracking_id: trackingId };
    });
  }, []);
  const [stats, setStats] = useState(null);
  const [overviewStats, setOverviewStats] = useState({
    realTimeVisitors: 0,
    trafficData: [],
    recentActivity: [],
    topReferrers: [],
    uniqueVisitors: 0,
    avgSessionDuration: '0m 0s'
  });
  
  const [loading, setLoading] = useState(true);
  const [projectError, setProjectError] = useState(null);
  const [statsError, setStatsError] = useState(null);
  const statsRequest = useRef(0);
  const [loadingChart, setLoadingChart] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Settings sync states
  const [projectName, setProjectName] = useState('');
  const [allowedOrigins, setAllowedOrigins] = useState([]);
  const [targetUrl, setTargetUrl] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [timezone, setTimezone] = useState('(GMT+05:30) Chennai, Kolkata, Mumbai, New Delhi');
  const [notifications, setNotifications] = useState({
    trafficSpikes: true,
    weeklyDigest: false
  });
  const [shareToken, setShareToken] = useState('');

  const loadStats = useCallback(async (projectId, showLoading = false) => {
    if (!projectId) return;
    const requestId = ++statsRequest.current;
    try {
      if (showLoading) setLoadingChart(true);
      const [statsData, detailedStats] = await Promise.all([
        apiRequest(`/analytics/projects/${projectId}/overview`),
        apiRequest(`/analytics/projects/${projectId}/traffic?range=${timeRange}&timezone=${encodeURIComponent(timezone)}`)
      ]);
      if (requestId !== statsRequest.current) return;
      setStatsError(null);
      setStats(statsData);
      setOverviewStats({
        ...detailedStats,
        recentActivity: detailedStats.activityList || []
      });
    } catch (err) {
      if (requestId === statsRequest.current) setStatsError(err);
    } finally {
      if (requestId === statsRequest.current) setLoadingChart(false);
    }
  }, [timeRange, timezone]);
  
  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const projectData = await apiRequest('/projects/' + encodeURIComponent(idOrName));
      setProjectError(null);
      setProject(projectData);
      setProjectName(projectData.name);
      setAllowedOrigins(projectData.allowed_origins ? projectData.allowed_origins.split(',').map(o => o.trim()) : []);
      setTargetUrl(projectData.target_url || '');
      setIsActive(projectData.is_active !== false);
      // Only show freshly issued snapshot credentials, never a legacy project UUID.
      setShareToken('');
      if (projectData.timezone) setTimezone(projectData.timezone);
      if (projectData.notifications) setNotifications(projectData.notifications);
    } catch (err) {
      setProject(null);
      setProjectError(err);
    } finally {
      setLoading(false);
    }
  }, [idOrName]);

  // Range changes and analytics failures must never reset project access or settings.
  useEffect(() => {
    if (project?.id) loadStats(project.id, true);
  }, [project?.id, loadStats]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveSettings = async (updatedData) => {
    setSaving(true);
    try {
      // If updatedData is provided, use it, otherwise use local states
      const nameToSave = projectSlug(updatedData?.name ?? projectName);

      if (!nameToSave) {
        showToast(nameHint, 'error');
        return false;
      }

      const body = {
        name: nameToSave,
        ...(updatedData?.allowedOrigins && {
          allowedOrigins: updatedData.allowedOrigins.filter(o => o.trim()).join(','),
        }),
        targetUrl: updatedData?.targetUrl || targetUrl,
        isActive: updatedData?.isActive !== undefined ? updatedData.isActive : isActive,
        timezone: updatedData?.timezone || timezone,
        notifications: updatedData?.notifications || notifications
      };

      const updatedProject = await apiRequest(`/projects/${project.id}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      });

      setProject(updatedProject);
      setProjectName(updatedProject.name);
      setAllowedOrigins(updatedProject.allowed_origins ? updatedProject.allowed_origins.split(',').map(o => o.trim()) : []);
      setTargetUrl(updatedProject.target_url || '');
      setIsActive(updatedProject.is_active !== false);
      setTimezone(updatedProject.timezone || timezone);
      setNotifications(updatedProject.notifications || notifications);
      
      showToast('Changes saved successfully', 'success');
      return updatedProject;
    } catch (err) {
      showToast(err.message, 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (confirmationName, loadUser) => {
    if (confirmationName !== project.name) {
      showToast('Project name mismatch', 'error');
      return false;
    }

    setDeleting(true);
    try {
      await apiRequest(`/projects/${project.id}`, { method: 'DELETE' });
      showToast('Project deleted successfully', 'success');
      loadUser();
      navigate('/dashboard/projects');
      return true;
    } catch (err) {
      showToast(err.message, 'error');
      setDeleting(false);
      return false;
    }
  };

  return {
    projectError, statsError, project, updateTrackingId, stats, overviewStats, loading, loadingChart, saving, deleting,
    projectName, setProjectName, allowedOrigins, setAllowedOrigins, 
    targetUrl, setTargetUrl, isActive, setIsActive, timezone, setTimezone,
    notifications, setNotifications, shareToken, setShareToken,
    loadData, loadStats, handleSaveSettings, handleDelete
  };
}
