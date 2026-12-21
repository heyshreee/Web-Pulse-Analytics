import { afterEach, expect, test, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { GoogleOAuthProvider } from '@react-oauth/google';
import Register from '../src/pages/Register';
import { MemoryRouter } from 'react-router-dom';
import {
  deploymentFromMeta,
  Deployment,
  hasBetaAccess,
  hasLiveLogs,
  visibleNotification,
} from '../src/context/deployment';
import { ProjectProvider } from '../src/context/ProjectProvider';
import { ToastProvider } from '../src/context/ToastProvider';
import { ThemeProvider } from '../src/context/ThemeProvider';
import Header from '../src/components/shell/Header';
import MobileNav from '../src/components/shell/MobileNav';
import { MenuItem } from '../src/components/ui/Overlay';
import Integrations from '../src/pages/Integrations';
import Sidebar from '../src/components/shell/Sidebar';
import IntegrationTab from '../src/components/project/tabs/IntegrationTab';
import { getSnippets, installationSnippet } from '../src/utils/snippetGenerator';
import { getSocketUrl, apiRequest } from '../src/utils/api';

const community = deploymentFromMeta({ cloudMode: false, billingEnabled: true });
const cloud = deploymentFromMeta({ cloudMode: true, billingEnabled: false });
const account = { id: 'local', name: 'Local', plan: 'max' };
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test('only explicit Community mode or a positive server entitlement unlocks an authenticated workspace', () => {
  expect(hasBetaAccess(null, community)).toBe(false);
  expect(hasBetaAccess({ id: 'local' }, community)).toBe(true);
  expect(community.billing).toBe(false);
  expect(hasBetaAccess(account, cloud)).toBe(false);
  for (const flag of [false, 'true', null, undefined, true]) {
    const user = { ...account, entitlements: { access: { v2_beta: flag } } };
    expect(hasBetaAccess(user, cloud)).toBe(flag === true);
    expect(hasBetaAccess(user, deploymentFromMeta({ cloudMode: 'false' }))).toBe(false);
  }
});

test('Live Logs respect Cloud feature overrides, paid tiers and Community access', () => {
  for (const plan of ['pro', 'max', 'enterprise']) expect(hasLiveLogs({ id: 'u', plan }, cloud)).toBe(true);
  for (const plan of ['nano', 'lite']) expect(hasLiveLogs({ id: 'u', plan }, cloud)).toBe(false);
  expect(hasLiveLogs({ ...account, entitlements: { features: { live_visitor_logs: false } } }, cloud)).toBe(false);
  expect(hasLiveLogs({ id: 'u' }, community)).toBe(true);
  expect(visibleNotification({ type: 'usage' }, false)).toBe(false);
  expect(visibleNotification({ type: 'security' }, false)).toBe(true);
  expect(visibleNotification({ type: 'billing' }, true)).toBe(true);
});

test('Community navigation and project selector contain no commercial or fictional project data', () => {
  vi.stubGlobal('localStorage', { getItem: () => 'dark' });
  const shell = (value) =>
    renderToStaticMarkup(
      <MemoryRouter>
        <Deployment.Provider value={value}>
          <ThemeProvider>
            <ToastProvider>
              <ProjectProvider>
                <Sidebar user={account} plan="max" />
                <Header user={account} plan="max" />
                <MobileNav />
              </ProjectProvider>
            </ToastProvider>
          </ThemeProvider>
        </Deployment.Provider>
      </MemoryRouter>,
    );
  expect(shell(community)).not.toMatch(/\/dashboard\/billing|>MAX<|My Website|admin@webpulse/);
  expect(shell(community)).toContain('No projects');
  expect(shell(cloud)).toContain('/dashboard/billing');
  expect(shell(cloud)).toContain('>MAX<');
  expect(shell(cloud).split('href="https://www.docs.webpulseanalytics.tech/"')).toHaveLength(4);
});

test('account menu destinations use native links and leave dashboard actions as buttons', () => {
  const markup = renderToStaticMarkup(<>
    <MenuItem href="https://www.docs.webpulseanalytics.tech/" target="_blank" rel="noopener noreferrer">Help &amp; docs</MenuItem>
    <MenuItem onClick={() => {}}>Settings</MenuItem>
  </>);
  expect(markup).toMatch(/<a href="https:\/\/www\.docs\.webpulseanalytics\.tech\/" role="menuitem"[^>]*target="_blank" rel="noopener noreferrer"/);
  expect(markup).toContain('<button type="button" role="menuitem"');
});

test('the signed-in integrations guide opens the documentation directly', () => {
  const html = renderToStaticMarkup(<MemoryRouter><ToastProvider><Integrations /></ToastProvider></MemoryRouter>);
  expect(html).toContain('href="https://www.docs.webpulseanalytics.tech/" aria-label="Open Documentation"');
});

test('custom API, socket, CSP and snippets stay on the configured installation', () => {
  vi.stubEnv('VITE_API_URL', 'https://collector.example.test/api');
  vi.stubEnv('VITE_CDN_URL', 'https://tracker.example.test');
  vi.stubEnv('VITE_SOCKET_URL', '');
  expect(getSocketUrl()).toBe('https://collector.example.test');
  const code = installationSnippet('trk_local');
  expect(code).toContain('https://collector.example.test/api/v1/track/script.js');
  expect(code).toContain('data-site="trk_local"');
  expect(installationSnippet(null)).toBe('');
  expect(() => installationSnippet('wpk_private')).toThrow();
  expect(getSnippets({ trackingId: 'trk_local' }).cdn).toContain('https://tracker.example.test/tracker.js');
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <Deployment.Provider value={community}>
        <ToastProvider>
          <IntegrationTab
            project={{ name: 'Fixture' }}
            allowedOrigins={[]}
            snippetType="cdn"
            activeSnippet="local"
            snippetLanguage="markup"
            setSnippetType={() => {}}
          />
        </ToastProvider>
      </Deployment.Provider>
    </MemoryRouter>,
  );
  expect(html).toContain('collector.example.test');
  expect(html).not.toMatch(/api\.webpulseanalytics\.tech|0 \/ 3|Infinity/);
});

test('V2 requests keep the surface header and cookie session', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, status: 204 });
  vi.stubGlobal('fetch', fetch);
  await apiRequest('/projects', { headers: { 'X-WebPulse-App': 'v1' } });
  expect(fetch.mock.calls[0][1]).toMatchObject({
    credentials: 'include',
    headers: {
      'X-WebPulse-App': 'v2_beta',
      'X-Requested-With': 'XMLHttpRequest',
    },
  });
});

test('registration explains the active deployment without advertising Nano on Community', () => {
  const render = value => renderToStaticMarkup(
    <MemoryRouter><Deployment.Provider value={value}><ToastProvider><GoogleOAuthProvider clientId="fixture"><Register /></GoogleOAuthProvider></ToastProvider></Deployment.Provider></MemoryRouter>
  );
  const local = render(community);
  expect(local).toContain('href="https://www.docs.webpulseanalytics.tech/"');
  expect(local).toContain('self-hosted Community Edition');
  expect(local).not.toContain('Nano');
  expect(render(cloud)).toContain('WebPulse Cloud');
});
