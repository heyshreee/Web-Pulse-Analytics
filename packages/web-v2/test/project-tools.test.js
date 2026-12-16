import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createApiKey, getApiKeys, revokeApiKey } from '../src/lib/supabase/apiKeys';
import { createAlert, deleteAlert, getAlerts } from '../src/lib/supabase/alerts';

beforeEach(() => {
  const store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: key => store.get(key) ?? null,
    setItem: vi.fn((key, value) => store.set(key, value))
  });
});

afterEach(() => vi.unstubAllGlobals());

it('uses the selected project for keys and never persists the returned secret', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ keys: [] }))
    .mockResolvedValueOnce(Response.json({ apiKey: 'test-only' }, { status: 201 }))
    .mockResolvedValueOnce(Response.json({ success: true }));
  vi.stubGlobal('fetch', fetch);
  const projectId = 'project-a';
  expect(await getApiKeys({ projectId })).toEqual([]);
  expect(await createApiKey({ projectId, name: 'Export' })).toBe('test-only');
  await revokeApiKey(projectId, 'key-1');
  expect(fetch.mock.calls.map(([url, options]) => [
    new URL(url, 'http://localhost').pathname, options.method || 'GET', options.credentials
  ])).toEqual([
    ['/api/v1/projects/project-a/api-keys', 'GET', 'include'],
    ['/api/v1/projects/project-a/api-keys', 'POST', 'include'],
    ['/api/v1/projects/project-a/api-keys/key-1', 'DELETE', 'include']
  ]);
  expect(localStorage.setItem).not.toHaveBeenCalled();
});

it('does not fabricate a key when a project is missing or the server rejects creation', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ error: 'Forbidden' }, { status: 403 }));
  vi.stubGlobal('fetch', fetch);
  await expect(createApiKey({ projectId: 'all' })).rejects.toThrow('Select a project');
  await expect(createApiKey({ projectId: 'project-a', name: 'Export' })).rejects.toThrow('Forbidden');
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(localStorage.setItem).not.toHaveBeenCalled();
});

it('shows only saved drafts for the selected projects and starts empty', async () => {
  expect(await getAlerts(['a'])).toEqual([]);
  const draft = await createAlert({ projectId: 'a', name: 'Visitors', threshold: '200%' });
  expect(await getAlerts(['b'])).toEqual([]);
  expect(await getAlerts(['a'])).toEqual([expect.objectContaining({ enabled: false, threshold: '200%' })]);
  await deleteAlert(draft.id);
  expect(await getAlerts(['a'])).toEqual([]);
});
