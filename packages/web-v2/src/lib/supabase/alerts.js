const STORAGE_KEY = 'webpulse_alerts';

function getStoredAlerts() {
  const rows = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  return rows.filter(row => row.project_id && row.id !== 'alt_1' && row.id !== 'alt_2');
}

function saveStoredAlerts(alerts) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(alerts));
}

export async function getAlerts(projectIds) {
  return getStoredAlerts().filter(row => projectIds.includes(row.project_id));
}

export async function createAlert(alertData) {
  const alerts = getStoredAlerts().slice();
  const newAlert = {
    id: `alt_${Date.now()}`,
    name: alertData.name || 'New alert',
    metric: alertData.metric || 'visitors',
    condition: alertData.condition || 'exceeds',
    threshold: alertData.threshold || '',
    enabled: false,
    project_id: alertData.projectId || null,
    created_at: new Date().toISOString(),
    last_triggered_at: null
  };
  alerts.unshift(newAlert);
  saveStoredAlerts(alerts);
  return newAlert;
}

export async function deleteAlert(id) {
  const alerts = getStoredAlerts().filter((a) => a.id !== id);
  saveStoredAlerts(alerts);
  return { success: true, id };
}
