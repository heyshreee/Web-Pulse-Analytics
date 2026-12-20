export function resolveProjectSelection(projects, preference) {
  if (!preference || typeof preference !== 'string' || preference === 'all') return 'all';
  if (projects.some(project => project.id === preference)) return preference;
  // A missing ID must never be reinterpreted as another project's name.
  if (/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(preference)) return 'all';
  const owned = projects.filter(project => project.isOwner !== false && project.name === preference);
  return owned.length === 1 ? owned[0].id : 'all';
}
