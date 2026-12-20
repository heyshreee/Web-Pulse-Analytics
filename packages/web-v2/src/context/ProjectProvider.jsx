import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { apiRequest } from '../utils/api';
import { ProjectContext } from './ProjectContext';
import { resolveProjectSelection } from './projectSelection';
import GlobalLoader from '../components/GlobalLoader';

export function ProjectProvider({ children }) {
  const [projects, setProjects] = useState([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [projectLoadFailed, setProjectLoadFailed] = useState(false);
  const [preferredProject, setSelectedProjectIdState] = useState(() => {
    try {
      const prefs = JSON.parse(localStorage.getItem('webpulse.prefs') || '{}');
      return prefs.projectId || 'all';
    } catch {
      return 'all';
    }
  });

  const [addProjectOpen, setAddProjectOpen] = useState(false);
  const [installSnippetTarget, setInstallSnippetTarget] = useState(null);

  const setSelectedProjectId = useCallback((id) => {
    setSelectedProjectIdState(id);
    try {
      const prefs = JSON.parse(localStorage.getItem('webpulse.prefs') || '{}');
      prefs.projectId = id;
      localStorage.setItem('webpulse.prefs', JSON.stringify(prefs));
    } catch {
      // ignore
    }
  }, []);

  const refreshProjects = useCallback(async () => {
    try {
      const data = await apiRequest('/projects');
      if (!Array.isArray(data)) throw new Error('Invalid project list');
      setProjects(data);
      setProjectLoadFailed(false);
      return data;
    } catch (err) {
      setProjects([]);
      setProjectLoadFailed(true);
      console.error('Failed to load projects in ProjectContext', err);
      return [];
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  useEffect(() => {
    // Layout mounts this provider only for an authorized session, keyed by user.
    refreshProjects();
  }, [refreshProjects]);

  // Preferences can outlive a project or a membership. Only expose IDs
  // resolved against this user's current list to analytics and settings.
  const selectedProjectId = useMemo(
    () => resolveProjectSelection(projects, preferredProject),
    [projects, preferredProject],
  );

  const currentProject = useMemo(() => {
    if (!projects.length) return null;
    if (selectedProjectId === 'all') {
      return {
        id: 'all',
        name: 'All Projects',
        env: `${projects.length} website${projects.length > 1 ? 's' : ''}`,
        installed: projects.some((p) => p.installed || (p.visitors && p.visitors > 0)),
        isAll: true
      };
    }
    return projects.find((p) => p.id === selectedProjectId) ?? null;
  }, [projects, selectedProjectId]);

  const openAddProject = useCallback(() => setAddProjectOpen(true), []);
  const closeAddProject = useCallback(() => setAddProjectOpen(false), []);
  const openInstallSnippet = useCallback((proj) => {
    const target = proj || currentProject;
    if (target?.isOwner !== false) setInstallSnippetTarget(target);
  }, [currentProject]);
  const closeInstallSnippet = useCallback(() => setInstallSnippetTarget(null), []);

  const value = useMemo(
    () => ({
      projects,
      loadingProjects,
      selectedProjectId,
      setSelectedProjectId,
      currentProject,
      refreshProjects,
      addProjectOpen,
      openAddProject,
      closeAddProject,
      installSnippetTarget,
      openInstallSnippet,
      closeInstallSnippet
    }),
    [
      projects,
      loadingProjects,
      selectedProjectId,
      setSelectedProjectId,
      currentProject,
      refreshProjects,
      addProjectOpen,
      openAddProject,
      closeAddProject,
      installSnippetTarget,
      openInstallSnippet,
      closeInstallSnippet
    ]
  );

  if (loadingProjects && preferredProject !== 'all') {
    return <GlobalLoader label="Loading projects…" subLabel="" />;
  }
  if (projectLoadFailed && preferredProject !== 'all') {
    return (
      <main className="min-h-screen grid place-content-center gap-4">
        <p role="alert">Could not load your projects.</p>
        <button type="button" onClick={() => { setLoadingProjects(true); refreshProjects(); }}>Retry</button>
      </main>
    );
  }
  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}
