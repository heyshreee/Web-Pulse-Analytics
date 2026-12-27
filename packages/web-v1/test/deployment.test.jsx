import { version } from '../package.json';
import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { GoogleOAuthProvider } from '@react-oauth/google';
import Register from '../src/pages/Register';
import StudioFooter from '../src/components/StudioFooter';
import { MemoryRouter } from 'react-router-dom';
import { Deployment, capabilities, canManageBilling, canUseTelegram } from '../src/context/deployment';
import { ToastProvider } from '../src/context/ToastProvider';
import PromotionPanel from '../src/components/PromotionPanel';
import Settings from '../src/pages/Settings';
import { InstanceDetails } from '../src/components/InstanceStatus';
import Admin from '../src/pages/Admin';
import IntegrationTab from '../src/components/project/tabs/IntegrationTab';
import { validateFrontend } from '../../../scripts/frontend-environment.mjs';

const enabled = capabilities({ cloudMode: true, billingEnabled: true, promotionsEnabled: true });
const held = capabilities({ cloudMode: true, billingEnabled: false, promotionsEnabled: true });
const community = capabilities({ cloudMode: false, billingEnabled: true, promotionsEnabled: true });
const render = (value, children) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <Deployment.Provider value={value}>
        <ToastProvider>{children}</ToastProvider>
      </Deployment.Provider>
    </MemoryRouter>,
  );

test('signed-in studio links directly to docs independently of the live socket', () => {
  const docs = /<a href="https:\/\/www\.docs\.webpulseanalytics\.tech\/"[^>]*>Docs<\/a>/;
  const offline = render(community, <StudioFooter showStatus={false} />);
  const online = render(held, <StudioFooter showStatus connected />);
  expect(offline).toMatch(docs);
  expect(online).toMatch(docs);
    expect(online).toContain(version);
  expect(offline).not.toContain('role="status"');
  expect(online).toContain('Connected');
  expect(online).toContain('href="/features"');
});

test('Community settings omit commercial tabs and integration has no fallback domain limit', () => {
  expect(render(community, <Settings />)).not.toMatch(/Billing &amp; Invoices|Usage &amp; Quota/);
  expect(render(held, <Settings />)).toContain('Billing &amp; Invoices');
  const html = render(
    community,
    <IntegrationTab
      project={{ name: 'Fixture' }}
      snippetType="cdn"
      allowedOrigins={[]}
      trackingUrl="https://collector.example.test/api/v1/track/demo"
      activeSnippet="local"
      snippetLanguage="markup"
    />,
  );
  expect(html).toContain('https://collector.example.test');
  expect(html).not.toMatch(/Infinity|0 \/ 3|api\.webpulseanalytics\.tech/);
});

test('only Community shows instance settings and reports real usage without invented defaults', () => {
  expect(render(community, <Settings />)).toContain('>Instance<');
  for (const deployment of [enabled, held, capabilities(null)]) {
    expect(render(deployment, <Settings />)).not.toContain('>Instance<');
  }
  expect(render(community, <InstanceDetails usage={{ edition: 'cloud' }} />)).toBe('');
  const summary = render(community, <InstanceDetails usage={{ edition: 'community', projectCount: 0, totalViews: 74 }} />);
  expect(summary).toContain('>0<');
  expect(summary).toContain('>74<');
  expect(summary).toContain('>—<');
  expect(summary).toContain('projects you own');
  expect(summary).not.toContain('Instance totals');
  const admin = render(community, <InstanceDetails usage={{
    edition: 'community', instance: { accounts: 2, projects: 3 },
  }} />);
  expect(admin).toContain('2 accounts');
  expect(admin).toContain('3 projects');
});

test('admin and checkout controls fail closed on missing, held or Community configuration', () => {
  for (const value of [community, held, capabilities(null), capabilities({ cloudMode: 'true' })]) {
    expect(render(value, <PromotionPanel current="nano" />)).toBe('');
    expect(canManageBilling(value, { platformAdmin: true })).toBe(false);
  }
  expect(canManageBilling(enabled, { role: 'admin' })).toBe(false);
  expect(canManageBilling(enabled, { platformAdmin: true })).toBe(true);
  expect(render(enabled, <PromotionPanel current="nano" />)).toContain('Preview discount');
  expect(render(enabled, <Admin />)).toContain('Issue offer');
  const quotas = render({ ...enabled, promotions: false }, <Admin />);
  expect(quotas).not.toContain('Issue offer');
  expect(quotas).toContain('Save limit');
});

test('Telegram honors explicit entitlements and legacy higher tier names', () => {
  for (const plan of ['pro', 'business', 'max', 'enterprise'])
    expect(canUseTelegram(enabled, { plan })).toBe(true);
  expect(canUseTelegram(enabled, { plan: 'max', features: { telegram: false } })).toBe(false);
  expect(canUseTelegram(enabled, { plan: 'lite' })).toBe(false);
  expect(canUseTelegram(community, {})).toBe(true);
});

test('custom origins require an explicit isolated build and preserve secret and URL checks', () => {
  const env = Object.fromEntries(
    ['API', 'MARKETING', 'CDN', 'V1_APP', 'V2_APP'].map((key, i) => [
      'VITE_' + key + '_URL',
      'https://host' + i + '.example.test',
    ]),
  );
  expect(() => validateFrontend(env, 'production')).toThrow();
  expect(() => validateFrontend(env, 'production', true)).not.toThrow();
  for (const extra of [
    { VITE_API_URL: 'https://api.webpulseanalytics.tech' },
    { VITE_API_URL: 'http://insecure.test' },
    { VITE_API_URL: 'https://user@api.test' },
    { VITE_JWT_SECRET: 'dummy' },
    { VITE_RAZORPAY_KEY_ID: 'invalid' },
  ]) {
    expect(() => validateFrontend({ ...env, ...extra }, 'production', true)).toThrow();
  }
});

test('registration explains the active deployment without advertising Nano on Community', () => {
  const render = value => renderToStaticMarkup(
    <MemoryRouter><Deployment.Provider value={value}><ToastProvider><GoogleOAuthProvider clientId="fixture"><Register /></GoogleOAuthProvider></ToastProvider></Deployment.Provider></MemoryRouter>
  );
  const local = render(community);
  expect(local).toContain('src="/logo-128.png"');
  expect(local).toContain('href="https://www.docs.webpulseanalytics.tech/"');
  expect(local).toContain('self-hosted Community Edition');
  expect(local).not.toContain('Nano');
  expect(render(held)).toContain('WebPulse Cloud');
});
