import { afterEach, describe, expect, it, vi } from 'vitest';
import { projectNameHint, projectSlug } from '../src/utils/projectName';
import { apiRequest, optionalMetric } from '../src/utils/api';

describe('project names', () => {
  it('previews exactly the name sent to the API', () => {
    const name = '  My   SaaS Platform_2 ';
    expect(projectSlug(name)).toBe('My-SaaS-Platform_2');
    expect(projectNameHint(name)).toBe('Will be saved as ' + projectSlug(name));
    expect(projectSlug('my-project_2')).toBe('my-project_2');
  });

  it.each(['', '   ', 'a/b', 'x?y', 'a.b', 'a#b'])('rejects %j', value => {
    expect(projectSlug(value)).toBe('');
  });
});

describe('dashboard request limits', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('shares overlapping reads only until completion or a write', async () => {
    const fetch = vi.fn(async () => Response.json({ id: 'one' }));
    vi.stubGlobal('fetch', fetch);
    const a = apiRequest('/projects/one');
    const b = apiRequest('/projects/one');
    expect(fetch).toHaveBeenCalledTimes(1);
    const write = apiRequest('/projects/one', { method: 'PUT' });
    const fresh = apiRequest('/projects/one');
    expect(fetch).toHaveBeenCalledTimes(3);
    await Promise.all([a, b, write, fresh]);
    await apiRequest('/projects/one');
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it('respects the server delay and allows reads when the delay expires', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: 'API_RATE_LIMIT_EXCEEDED' },
        { status: 429, headers: { 'Retry-After': '3' } }))
      .mockImplementation(async () => Response.json({ ok: true }));
    vi.stubGlobal('fetch', fetch);
    const expected = { status: 429, retryAt: Date.now() + 3000 };
    await expect(apiRequest('/projects/one')).rejects.toMatchObject(expected);
    vi.advanceTimersByTime(2999);
    await expect(apiRequest('/analytics/overview')).rejects.toMatchObject(expected);
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    await expect(apiRequest('/projects/one')).resolves.toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('allows logout during a cooldown and clears it for the next session', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: 'API_RATE_LIMIT_EXCEEDED' },
        { status: 429, headers: { 'Retry-After': '60' } }))
      .mockImplementation(async () => Response.json({ ok: true }));
    vi.stubGlobal('fetch', fetch);
    await expect(apiRequest('/projects')).rejects.toMatchObject({ status: 429 });
    await apiRequest('/auth/logout', { method: 'POST' });
    await expect(apiRequest('/projects')).resolves.toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('propagates throttling instead of displaying missing metrics as zero', () => {
    const error = Object.assign(new Error('limited'), { status: 429 });
    expect(() => optionalMetric(error)).toThrow(error);
    expect(optionalMetric({ status: 503 })).toBeNull();
  });

  it('preserves permission errors without applying rate limits', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'Forbidden' }, { status: 403 })));
    await expect(apiRequest('/projects/one')).rejects.toMatchObject({ status: 403, message: 'Forbidden' });
  });
});
