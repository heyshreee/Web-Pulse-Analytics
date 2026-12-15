import { apiRequest } from '../../utils/api';

function keysPath(projectId) {
  if (!projectId || projectId === 'all') throw new Error('Select a project first');
  return `/projects/${encodeURIComponent(projectId)}/api-keys`;
}

export async function getApiKeys({ projectId }) {
  const { keys } = await apiRequest(keysPath(projectId));
  return keys;
}

export async function createApiKey({ projectId, name }) {
  const { apiKey } = await apiRequest(keysPath(projectId), {
    method: 'POST',
    body: JSON.stringify({ name })
  });
  if (!apiKey) throw new Error('No key was returned');
  return apiKey;
}

export function revokeApiKey(projectId, id) {
  return apiRequest(`${keysPath(projectId)}/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
