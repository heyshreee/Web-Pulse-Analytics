// Reproducible end-to-end browser acceptance test using playwright-core + Chrome,
// disposable local PostgreSQL, PostgREST, Express, and Vite.
// Supports env overrides:
//   EDITION=community|cloud (default: community)
//   PLAYWRIGHT_MODULE=/path/to/playwright-core
//   PG_BIN=/path/to/postgres/bin
//   POSTGREST_BIN=/path/to/postgrest
//   EVIDENCE_DIR=/path/to/output/screenshots
// WP_TEST_CHECKOUT_FILE opts Cloud into hosted Razorpay test orders only.
import './acceptance/local-environment.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { startLocalDatabase, freePort, waitForHttp, killProc } from './acceptance/local-database.mjs';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const EDITION = (process.env.EDITION || 'community').toLowerCase();
const IS_CLOUD = EDITION === 'cloud';
if (!['community', 'cloud'].includes(EDITION)) {
  throw new Error(`Invalid EDITION=${EDITION}. Use community or cloud.`);
}

const HOST = '127.0.0.1';
// Keep the developer's dashboards and disposable accounts running during acceptance.
const offset = process.argv.includes('--alternate-ports') ? 200 : 0;
const API_PORT = 3000 + offset;
const V1_PORT = 5173 + offset;
const MKT_PORT = 5174 + offset;
if (process.argv.includes('--include-beta')) throw Error('Restore the archived V2 workspace and tooling before running Beta acceptance.');
const includeBeta = false;
const V2_PORT = 5175 + offset;
const API_URL = `http://${HOST}:${API_PORT}`;
const V1_URL = `http://${HOST}:${V1_PORT}`;
const MKT_URL = `http://${HOST}:${MKT_PORT}`;
const V2_URL = `http://${HOST}:${V2_PORT}`;

const EVIDENCE_DIR = resolve(
  process.env.EVIDENCE_DIR || join(tmpdir(), 'webpulse-browser-evidence', EDITION),
);
mkdirSync(EVIDENCE_DIR, { recursive: true });

function loadPlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_MODULE,
    'playwright-core',
    'playwright',
    join(tmpdir(), 'wp5-browser', 'node_modules', 'playwright-core'),
  ].filter(Boolean);
  for (const mod of candidates) {
    try {
      return require(mod);
    } catch {
      // try next
    }
  }
  throw new Error(
    `playwright-core not found. Set PLAYWRIGHT_MODULE or install playwright-core. Tried: ${candidates.join(', ')}`,
  );
}

import { finish, checkRoute } from './acceptance/verdict.mjs';
import { checkoutAsset, checkoutAbort, checkoutHeader } from './acceptance/provider-network.mjs';
import { accessibilityAudit } from './acceptance/accessibility.mjs';

async function startVite(workspace, port, tempDir) {
  const viteRunner = join(REPO_ROOT, 'scripts', 'acceptance', 'vite.mjs');
  const proc = spawn(process.execPath, [viteRunner, String(port), join(tempDir, String(port))], {
    cwd: join(REPO_ROOT, workspace),
    env: {
      ...Object.fromEntries(
        Object.entries(process.env).filter(
          ([key]) => !/^(RAZORPAY_|SUPABASE_|RESEND_|JWT_SECRET|WP_TEST_CHECKOUT_FILE)/.test(key),
        ),
      ),
      NODE_OPTIONS: '--max-old-space-size=480',
      GOMAXPROCS: '1',
      GOMEMLIMIT: '96MiB',
      VITE_API_URL: `${API_URL}/api`,
      VITE_SOCKET_URL: API_URL,
      VITE_ENABLE_SOCKET: 'true',
      VITE_APP_URL: V1_URL,
      VITE_V1_APP_URL: V1_URL,
      VITE_V2_APP_URL: V2_URL,
      VITE_MARKETING_URL: MKT_URL,
      VITE_CDN_URL: API_URL,
      VITE_GOOGLE_CLIENT_ID: '',
      VITE_RAZORPAY_KEY_ID: '',
    },
    stdio: 'ignore',
    windowsHide: true,
  });
  try {
    await waitForHttp(`http://${HOST}:${port}/`, 60000);
  } catch (e) {
    killProc(proc);
    throw e;
  }
  return proc;
}

const VIEWPORTS = [
  { name: '360x800', width: 360, height: 800 },
  { name: '390x844', width: 390, height: 844 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1024x768', width: 1024, height: 768 },
  { name: '1280x800', width: 1280, height: 800 },
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1920x1080', width: 1920, height: 1080 },
];

async function checkOverflow(page, label) {
  const result = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  return { label, ...result, overflow: result.scrollWidth > result.innerWidth + 2 };
}

async function run() {
  const realFetch = globalThis.fetch;
  const checkoutFile = process.env.WP_TEST_CHECKOUT_FILE;
  const { chromium } = loadPlaywright();

  let database;
  let browser = null;
  let trackedSite = null;
  let trackedTrackingId = 'trk_placeholder';
  let backendServer = null;
  let viteV1 = null;
  let viteMkt = null;

  const summary = report;
  const audit = report.audit ? accessibilityAudit(EVIDENCE_DIR, IS_CLOUD, includeBeta) : null;
  const record = (name, ok, detail = '') => {
    summary.steps.push({ name, ok, detail });
    persist();
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${detail ? ` — ${detail}` : ''}`);
  };

  try {
    // Fail before creating fixtures if any fixed port belongs to an existing service.
    for (const port of [API_PORT, V1_PORT, MKT_PORT, ...(includeBeta ? [V2_PORT] : [])]) {
      await new Promise((resolve, reject) => {
        const probe = createServer();
        probe.once('error', reject);
        probe.listen(port, HOST, () => probe.close(resolve));
      });
    }
    database = await startLocalDatabase();
    const { dbPool, tempDir, proxyPort, serviceRoleJwt, appJwtSecret } = database;

    // 3. Independent local tracked website
    const trackedPort = await freePort();
    const trackedOrigin = `http://${HOST}:${trackedPort}`;
    let verificationFile;
    trackedSite = createHttpServer((req, res) => {
      if (verificationFile && req.url === new URL(verificationFile.url).pathname) {
        res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
        return res.end(verificationFile.content);
      }
      const path = req.url === '/pricing' ? '/pricing' : req.url === '/docs' ? '/docs' : '/';
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(`<!doctype html><html><head><title>Tracked Fixture ${path}</title>
<script>window.tracker=window.tracker||function(){(window.tracker.q=window.tracker.q||[]).push(arguments)};</script>
<script src="${API_URL}/api/track/script.js" data-site="${trackedTrackingId}" async></script>
</head><body><h1>Tracked Page ${path}</h1>
<a href="/pricing">Pricing</a> <a href="/docs">Docs</a>
<button id="fire-evt" onclick="window.tracker('track','signup_click',{plan:'demo'})">Fire Event</button>
</body></html>`);
    });
    await new Promise((r) => trackedSite.listen(trackedPort, HOST, r));

    // 4. Express + Socket.IO backend (intercept external Resend calls only)
    const notifications = [],
      receipts = [];
    const hosted = IS_CLOUD && checkoutFile;
    const { testCredentials, hostedCheckout } = await import('./acceptance/hosted-checkout.mjs');
    if (hosted) Object.assign(process.env, testCredentials(hosted));
    const sentOtps = new Map();
    Object.assign(process.env, {
      NODE_ENV: 'test',
      CLOUD_MODE: IS_CLOUD ? 'true' : 'false',
      BILLING_HOLD: IS_CLOUD ? 'false' : 'true',
      BILLING_ENABLED: IS_CLOUD ? 'true' : 'false',
      WP_PROMOTIONS_ENABLED: 'false',
      SUPABASE_URL: `http://${HOST}:${proxyPort}`,
      SUPABASE_SERVICE_KEY: serviceRoleJwt,
      JWT_SECRET: appJwtSecret,
      RESEND_API_KEY: 're_test_browser_fixture',
      RESEND_FROM_EMAIL: 'noreply@example.test',
      FRONTEND_URL: V1_URL,
      FRONTEND_URLS: `${V1_URL},${MKT_URL},${V2_URL},${trackedOrigin}`,
      V1_FRONTEND_URL: V1_URL,
      V2_FRONTEND_URL: V2_URL,
      MARKETING_FRONTEND_URL: MKT_URL,
      BACKEND_URL: API_URL,
      PORT: String(API_PORT),
    });

    globalThis.fetch = async (url, options) => {
      const parsed = typeof url === 'string' ? new URL(url) : url instanceof URL ? url : new URL(url.url);
      if (parsed.hostname === 'api.resend.com') {
        const body = options?.body ? JSON.parse(String(options.body)) : {};
        const to = Array.isArray(body.to) ? body.to[0] : body.to;
        const textOnly = String(body.html || '').replace(/<[^>]+>/g, ' ');
        if (body.subject?.startsWith('Receipt for Transaction') && body.attachments?.length)
          receipts.push(to);
        if (textOnly.includes('Password Has Been Changed')) notifications.push(to);
        const otpMatch = textOnly.match(/\b(\d{6})\b/);
        if (to && otpMatch) sentOtps.set(String(to).toLowerCase(), otpMatch[1]);
        return new Response(JSON.stringify({ id: 'browser_email_fixture' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (parsed.hostname === 'ipwho.is') return Response.json({ success: false });
      assert.equal(parsed.hostname, HOST);
      return realFetch(url, { ...options, redirect: 'error' });
    };

    const { createServer: createNodeHttp } = await import('node:http');
    const { Server: SocketServer } = await import('socket.io');
    const { default: createApp } = await import('../packages/server/src/app.js');
    const { default: setupVisitorSocket } = await import('../packages/server/src/socket/visitorSocket.js');

    const startBackend = async () => {
      const app = createApp();
      const httpSrv = createNodeHttp(app);
      const io = new SocketServer(httpSrv, {
        cors: { origin: [V1_URL, MKT_URL, V2_URL], credentials: true },
      });
      global.io = io;
      setupVisitorSocket(io);
      await new Promise((r) => httpSrv.listen(API_PORT, HOST, r));
      return { httpSrv, io };
    };
    backendServer = await startBackend();
    await waitForHttp(`${API_URL}/health`);
    record('Isolated backend + DB + PostgREST startup', true, `${EDITION} on :${API_PORT}`);

    // Start only the frontend needed for each journey to bound peak memory.
    viteMkt = await startVite('packages/marketing', MKT_PORT, tempDir);

    // 6. Launch Chrome
    browser = await chromium.launch({
      channel: 'chrome',
      headless: true,
      args: ['--disable-gpu', '--no-sandbox'],
    });

    const monitored = async () => {
      const requests = new WeakMap();
      const isolatedScripts = new Set();
      const observe = (scenario, kind, host) => summary.checkoutObservations.push({ scenario, kind, host });
      const activeScenario = () => {
        if (!hosted) return;
        const last = summary.steps.at(-1)?.name || '';
        return /^(?:Test order |Hosted )(cancel|failure|success)$/.exec(last)?.[1];
      };
      const ctx = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        serviceWorkers: 'block',
      });
      await ctx.routeWebSocket('**/*', (socket) => {
        const u = new URL(socket.url());
        if (u.hostname === HOST) return socket.connectToServer();
        summary.blockedProductionAttempts.push(u.hostname);
        return socket.close();
      });
      await ctx.route('**/*', (route) => {
        const u = new URL(route.request().url());
        const scenario = activeScenario();
        if (hosted && u.protocol === 'https:' && !u.port && !u.username && !u.password) {
          const request = route.request();
          const info = {
            scenario,
            url: u,
            frame: new URL(request.frame().url() || 'about:blank').origin,
            method: request.method(),
            type: request.resourceType(),
          };
          requests.set(request, info);
          if (/(^|\.)(razorpay\.(com|in)|rzp\.io)$/.test(u.hostname)) return route.continue();
          const asset = scenario && checkoutAsset(info);
          if (asset === 'read') return route.continue();
          if (asset === 'isolate') {
            info.isolated = true;
            isolatedScripts.add(u.href);
            observe(scenario, 'optional script blocked by guard', u.hostname);
            return route.abort();
          }
        }
        if (u.hostname === HOST) return route.continue();
        if (['fonts.googleapis.com', 'fonts.gstatic.com'].includes(u.hostname))
          return route.fulfill({ contentType: 'text/css', body: '' });
        if (
          u.hostname === 'raw.githubusercontent.com' &&
          u.pathname ===
            '/vasturiano/react-globe.gl/master/example/datasets/ne_110m_admin_0_countries.geojson'
        )
          return route.fulfill({ json: { type: 'FeatureCollection', features: [] } });
        summary.blockedProductionAttempts.push(u.hostname);
        return route.abort();
      });
      // BrowserContext emits weberror for every page, including bank popups.
      ctx.on('weberror', (event) => summary.pageErrors.push(event.error()?.name || 'Error'));
      ctx.on('requestfailed', (r) => {
        const path = new URL(r.url()).pathname,
          error = r.failure().errorText;
        // Chromium can cancel the initial logo before Playwright dispatches
        // its route. Require the original provider referrer for this case.
        const info =
          requests.get(r) ??
          (hosted && r.resourceType() === 'image'
            ? {
                scenario: activeScenario(),
                url: new URL(r.url()),
                method: r.method(),
                type: 'image',
                frame: new URL(r.headers().referer || 'about:blank').origin,
              }
            : null);
        if (info) {
          const reason =
            info.isolated && error === 'net::ERR_FAILED'
              ? 'guard rejected optional script'
              : checkoutAbort(info, error);
          if (reason) return observe(info.scenario, reason, info.url.hostname);
        }
        // React StrictMode cancels the first metadata effect during dev remount.
        if (path === '/api/v1/meta' && error === 'net::ERR_ABORTED') return;
        if (
          error === 'net::ERR_ABORTED' &&
          path === '/api/v1/projects/browser-one/analytics/export' &&
          r.isNavigationRequest()
        )
          return; // Chrome hands the navigation to the download manager. File asserted below.
        const host = new URL(r.url()).hostname;
        summary.networkFailures.push({
          host,
          after: summary.steps.at(-1)?.name,
          path: host === HOST ? path : 'external',
          type: r.resourceType(),
          error,
        });
      });
      ctx.on('response', (r) => {
        const u = new URL(r.url());
        if (
          hosted &&
          u.origin === 'https://api.razorpay.com' &&
          u.pathname === '/v1/standard_checkout/consents'
        ) {
          observe(activeScenario(), r.request().method() + ' consent HTTP ' + r.status(), u.hostname);
        }
        if (r.status() < 400) return;
        const path = new URL(r.url()).pathname;
        summary.networkFailures.push({
          host: new URL(r.url()).hostname,
          after: summary.steps.at(-1)?.name,
          path: new URL(r.url()).hostname === HOST ? path : 'external',
          status: r.status(),
        });
      });
      ctx.on('console', (m) => {
        if (m.type() !== 'error') return;
        const source = new URL(m.location().url || 'about:blank');
        const scenario = activeScenario();
        if (scenario && checkoutHeader(source, m.text()))
          return observe(scenario, 'SDK cannot read cross-origin response header', source.hostname);
        if (isolatedScripts.has(source.href) && m.text() === 'Failed to load resource: net::ERR_FAILED')
          return observe(scenario, 'browser reported blocked optional script', source.hostname);
        summary.consoleErrors.push({
          source: new URL(m.location().url || 'about:blank').hostname,
          line: m.location().lineNumber,
        });
      });
      return ctx;
    };
    const context = await monitored();
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: V1_URL });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.setDefaultNavigationTimeout(30000);
    // Playwright's load state can still be idle from the previous SPA route.
    // Wait for the current route's requests before replacing its document.
    const pending = new Set();
    let lastActivity = 0;
    page.on('request', (request) => {
      const host = new URL(request.url()).hostname;
      if (
        [HOST, 'raw.githubusercontent.com'].includes(host) &&
        ['fetch', 'xhr'].includes(request.resourceType())
      ) {
        pending.add(request);
        lastActivity = Date.now();
      }
    });
    const complete = (request) => {
      if (pending.delete(request)) lastActivity = Date.now();
    };
    page.on('requestfinished', complete);
    page.on('requestfailed', complete);
    const settle = async () => {
      const deadline = Date.now() + 10000;
      lastActivity = Date.now();
      while (pending.size || Date.now() - lastActivity < 750) {
        assert.ok(Date.now() < deadline, 'Dashboard requests did not settle');
        await page.waitForTimeout(50);
      }
    };
    const go = async (url) => {
      await settle();
      await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
      console.log('Route', new URL(page.url()).pathname, await page.locator('h1').allTextContents());
    };
    const button = (name) => page.getByRole('button', { name, exact: true }).first();
    const action = async (path, click, status = 200) => {
      const [res] = await Promise.all([
        page.waitForResponse(
          (r) =>
            new URL(r.url()).pathname === '/api/v1' + path &&
            !['GET', 'OPTIONS'].includes(r.request().method()),
        ),
        click(),
      ]);
      assert.equal(res.status(), status, path);
      return res.json();
    };
    const snap = async (name) => {
      const p = join(EVIDENCE_DIR, `${name}.png`);
      await page.screenshot({
        path: p,
        mask: [
          page.locator('pre, input[type=password], input[inputmode=numeric]'),
          page.getByText(/^trk_[A-Za-z0-9_-]+$/),
        ],
        maskColor: '#444',
        fullPage: false,
        animations: 'disabled',
      });
      summary.screenshots.push(p);
    };

    const responsive = async (label, dashboard = true) => {
      if (process.argv.includes('--diagnostic')) return;
      const expectedUrl = page.url();
      for (const theme of ['dark', 'light']) {
        await page.evaluate((t) => localStorage.setItem('theme', t), theme);
        if (label !== 'otp') {
          await settle();
          await page.reload({ waitUntil: 'networkidle' });
        }
        await page.keyboard.press('Tab');
        await page.waitForTimeout(180);
        assert.ok(
          await page.evaluate(() => document.activeElement !== document.body),
          label + ' keyboard focus',
        );
        for (const vp of VIEWPORTS) {
          await page.setViewportSize({ width: vp.width, height: vp.height });
          // Allow ResizeObserver and the chart render to finish before measuring.
          await page.evaluate(
            () =>
              new Promise((resolve) =>
                requestAnimationFrame(() =>
                  requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
                ),
              ),
          );
          const key = label + '-' + theme + '-' + vp.name;
          if (label === 'dashboard' && vp.width === 390) {
            await button('Open navigation menu').click();
            const docs = page.locator('aside').getByRole('link', { name: 'Help & Docs' });
            await docs.click({ trial: true });
            const box = await docs.boundingBox();
            assert.ok(box && box.y >= 0 && box.y + box.height <= vp.height, 'Mobile docs link fits the drawer');
            if (IS_CLOUD) {
              const plan = await page.locator('aside').getByRole('link', { name: 'Manage plan' }).boundingBox();
              assert.ok(plan && plan.y + plan.height <= box.y, 'Docs follows the plan control');
            }
            const selected = page.locator('a[aria-current=page]').first();
            await selected.click();
            await page.waitForTimeout(200);
          }
          if (label === 'beta') {
            // Sidebar transitions and the chart's ResizeObserver run on
            // different frames. Measure only once the SVG fits its new card.
            await page.waitForFunction(() => {
              const shell = document.querySelector('.app');
              if (!shell || shell.getAnimations().some(
                (animation) => animation.transitionProperty === 'grid-template-columns' &&
                  animation.playState === 'running',
              )) return false;
              const chart = document.querySelector('.chart');
              const plot = chart?.querySelector('.recharts-area-curve');
              if (!plot) return false;
              const frame = chart.getBoundingClientRect();
              const line = plot.getBoundingClientRect();
              return line.width > 100 && line.height > 10 && line.left >= Math.max(frame.left - 2, 0) &&
                line.right <= Math.min(frame.right, innerWidth) + 2 && line.width >= frame.width - 60;
            });
          }
          const state = await page.evaluate((betaOrigin) => {
            const root = document.documentElement,
              style = getComputedStyle(root);
            return {
              dark: root.classList.contains('dark'),
              theme: localStorage.getItem('theme'),
              bg: style.getPropertyValue(location.origin === betaOrigin ? '--background' : '--wp-bg-canvas').trim(),
              focus: document.activeElement.tagName,
              text: document.body.innerText.length,
              clipped: [...document.querySelectorAll('input,button,select,table,canvas,[role=img]')]
                .filter((el) => {
                  const box = el.getBoundingClientRect();
                  return box.width && box.left >= 0 && box.left < innerWidth && box.right > innerWidth + 2;
                })
                .filter((el) => {
                  // A wide table is usable only when its own container scrolls.
                  if (el.tagName !== 'TABLE') return true;
                  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
                    if (
                      ['auto', 'scroll'].includes(getComputedStyle(p).overflowX) &&
                      p.scrollWidth > p.clientWidth
                    )
                      return false;
                  }
                  return true;
                })
                .map((el) => el.tagName),
            };
          }, V2_URL);
          assert.ok(state.text > 30);
          assert.equal(page.url(), expectedUrl);
          assert.doesNotMatch(
            await page.locator('body').innerText(),
            /Something went wrong|An unexpected client error occurred/i,
          );
          if (label === 'login' || label === 'register') {
            const layout = await page.locator('.noir-auth-horizon').evaluate(el => {
              const box = el.getBoundingClientRect();
              return {
                fixed: getComputedStyle(el).position === 'fixed',
                clear: box.height >= 120 &&
                  el.previousElementSibling.getBoundingClientRect().bottom <= box.top + 1 &&
                  box.bottom <= el.nextElementSibling.getBoundingClientRect().top + 1,
              };
            });
            assert.equal(layout.fixed, vp.width >= 768, label + ' globe placement');
            if (vp.width < 768) assert.ok(layout.clear, label + ' globe must clear the form and footer');
          }
          if (label === 'marketing') {
            const sizes = await page.locator('#preview .tour-metrics strong').evaluateAll(nodes =>
              nodes.map(node => getComputedStyle(node).fontSize));
            assert.deepEqual(sizes, ['24px', '24px', '24px', '24px'], 'Preview KPI scale at ' + vp.width);
          }
          if (label === 'dashboard') {
            const sizes = await page.locator('.wp-kpi-value').evaluateAll(nodes =>
              nodes.map(node => getComputedStyle(node).fontSize));
            assert.ok(sizes.length >= (IS_CLOUD ? 4 : 3) && sizes.every(size => size === '24px'), 'V1 KPI scale at ' + vp.width);
          }
          if (!dashboard) assert.equal(state.dark, true);
          if (dashboard) {
            assert.equal(state.theme, theme);
            assert.equal(state.dark, theme === 'dark');
            assert.equal(
              state.bg,
              label === 'beta' ? (state.dark ? '#09090b' : '#fafafa') : state.dark ? '#09090b' : '#ffffff',
            );
          }
          const ov = await checkOverflow(page, key);
          if (ov.overflow || state.clipped.length) {
            summary.overflows.push({ ...ov, clipped: state.clipped });
            await snap('overflow-' + key);
          }
          if (label === 'beta') {
            // The card can have a normal size while its SVG is collapsed.
            // This fixture has one visitor in the latest hourly bucket.
            const curve = page.locator('.chart .recharts-area-curve').first();
            await curve.waitFor({ state: 'visible' });
            const box = await curve.boundingBox();
            assert.ok(
              box && box.width > 100 && box.height > 10 && box.x >= 0 && box.x + box.width <= vp.width + 2,
              key + ' visible V2 traffic series',
            );
            state.chart = { width: Math.round(box.width), height: Math.round(box.height) };
          }
          summary.surfaces.push({ key, ...state });
          if (['390x844', '1440x900'].includes(vp.name)) {
            if (label === 'analytics') {
              // Give Recharts time to finish resizing and tracing the week's two views.
              await page.waitForFunction(() => {
                const chart = document.querySelector('.recharts-area-curve');
                if (!chart) return false;
                const box = chart.getBoundingClientRect();
                return box.width > 100 && box.height > 10 && box.right <= innerWidth + 2;
              });
              await page.waitForTimeout(1600);
            }
            await snap(key);
            await audit?.scan(page, key);
          }
        }
      }
      await page.setViewportSize({ width: 1280, height: 800 });
    };
    // --- Marketing Journey ---
    await page.goto(`${MKT_URL}/`, { waitUntil: 'networkidle' });
    await responsive('marketing', false);
    checkRoute(
      page.url(),
      MKT_URL + '/',
      await page.getByRole('heading', { name: /Understand your traffic/i }).isVisible(),
      await page.getByRole('link', { name: 'Live demo', exact: true }).isVisible(),
    );
    await page.getByRole('tab', { name: 'POST /track/events' }).click();
    await page.getByRole('tabpanel').filter({ hasText: 'Headers:' }).waitFor();
    await page.getByRole('tab', { name: 'Live event feed' }).click();
    await page.locator('.mkt-feed-item').first().waitFor();
    for (const guide of ['cloud', 'self-hosted']) {
      await page.locator('#deployments a[href="/' + guide + '"]').waitFor();
    }
    const preview = page.locator('#preview');
    await preview.getByRole('button', { name: '7d', exact: true }).click();
    await preview.getByText('31,490', { exact: true }).waitFor();
    await preview.getByRole('button', { name: 'Play tour' }).waitFor();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await preview.getByRole('button', { name: 'Play tour' }).click();
    await preview.locator('[data-running="true"] .cross').waitFor();
    const cursor = preview.locator('.demo-pointer');
    await cursor.waitFor();
    const startPointer = await cursor.boundingBox();
    const initialRow = await preview.locator('.tour-row').first().innerText();
    await preview.getByText(/Tue · 4,210 views/).waitFor();
    await page.waitForTimeout(800);
    assert.notDeepEqual(await cursor.boundingBox(), startPointer);
    assert.notEqual(await preview.locator('.tour-row').first().innerText(), initialRow);
    await preview.getByRole('button', { name: 'Pause tour' }).click();
    await preview.locator('[data-running="false"]').waitFor();
    await preview.getByRole('button', { name: 'Play tour' }).click();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await preview.getByRole('button', { name: 'Play tour' }).waitFor();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await preview.getByRole('button', { name: /Thu, 5120 views/ }).click();
    await preview.getByText(/Thu · 5,120 views/).waitFor();
    await preview.getByRole('button', { name: 'Sources' }).click();
    await preview.locator('.demo-feed > div:first-child').getByText('github.com', { exact: true }).waitFor();
    await preview.getByRole('button', { name: 'Activity', exact: true }).click();
    await preview.getByRole('button', { name: /docs\/getting-started/ }).click();
    await preview.getByText(/Berlin · Desktop/).waitFor();
    assert.equal(await preview.getByRole('group', { name: 'Dashboard version' }).count(), 0);
    assert.equal(await page.getByRole('region', { name: 'Dashboard reports' }).count(), 0);
    assert.equal(await page.locator('a[href*=":5175"], a[href*="beta.webpulseanalytics.tech"]').count(), 0);
    assert.doesNotMatch(await page.locator('body').innerText(), /\bBeta\b/i);
    record('Marketing homepage', true, await page.title());
    const header = page.locator('[data-marketing-nav]');
    assert.equal(await header.getByRole('link', { name: 'WebPulse on GitHub' }).getAttribute('href'),
      'https://github.com/heyshreee/Web-Pulse-Analytics');
    await header.getByRole('link', { name: 'Status' }).waitFor();
    await header.getByRole('link', { name: 'Changelog' }).click();
    await page.getByRole('heading', { name: 'Changelog', exact: true }).waitFor();
    await page.locator('article h2').first().waitFor();
    assert.equal(page.url(), MKT_URL + '/changelog');

    await page.goto(`${MKT_URL}/pricing`, { waitUntil: 'networkidle' });
    await responsive('pricing', false);
    checkRoute(
      page.url(),
      MKT_URL + '/pricing',
      await page.getByRole('heading', { name: /Simple, transparent/i }).isVisible(),
      await page.getByText('Managed Cloud', { exact: true }).first().isVisible(),
    );
    assert.doesNotMatch(await page.locator('body').innerText(), /\bBeta\b/i);
    record('Marketing pricing', true);
    await page.goto(MKT_URL + '/beta/login', { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Page not found' }).waitFor();
    assert.equal(page.url(), MKT_URL + '/beta/login');

    await page.goto(`${MKT_URL}/docs`, { waitUntil: 'networkidle' });
    await responsive('docs', false);
    checkRoute(
      page.url(),
      MKT_URL + '/docs',
      await page.getByRole('heading', { name: /Everything you need/i }).isVisible(),
      await page.getByText('Read the guides', { exact: true }).first().isVisible(),
    );
    assert.equal(await page.locator('[data-marketing-nav]').count(), 0);
    await page.keyboard.press('/');
    const docsSearch = page.getByRole('searchbox', { name: 'Search docs' });
    await docsSearch.fill('Tracking ID');
    const topResult = page.getByRole('dialog').getByRole('link').first();
    assert.equal(await topResult.getAttribute('href'), 'https://www.docs.webpulseanalytics.tech/docs/tracking#tracking-id');
    await docsSearch.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await page.getByRole('combobox', { name: 'Language' }).selectOption('es');
    await page.locator('html[lang="es"] h1').waitFor();
    await page.getByRole('button', { name: 'Buscar en la documentación' }).click();
    await page.getByRole('searchbox').fill('ID de seguimiento');
    assert.equal(await topResult.getAttribute('href'), 'https://www.docs.webpulseanalytics.tech/docs/tracking?lang=es#tracking-id');
    await page.keyboard.press('Escape');
    record('Marketing docs', true);

    // --- Registration & Email Verification ---
    // Hosted checkout validates the account's prefilled email domain.
    const email = hosted ? 'webpulse-checkout@example.com' : `browser-${EDITION}@example.test`;
    const password = 'StrongTestPassword123!';
    const newPassword = 'UpdatedTestPassword456!';

    await page.goto('about:blank');
    killProc(viteMkt);
    viteMkt = null;
    viteV1 = await startVite('packages/web-v1', V1_PORT, tempDir);
    await page.goto(`${V1_URL}/register`, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('a[href^="' + V2_URL + '"]').count(), 0);
    await responsive('register', false);
    await page.fill('input[name="name"], input[placeholder*="name" i], input[type="text"]', 'Browser Tester');
    await page.fill('input[type="email"]', email);
    await page.fill('input[type="password"]', password);
    const submitBtn = page.locator('button[type="submit"]').first();
    await submitBtn.click();
    await page.locator('input[inputmode=numeric]').first().waitFor();

    // Confirm user exists in DB and fetch OTP from controlled email capture
    const userRow = (await dbPool.query('SELECT id, is_verified FROM users WHERE lower(email) = $1', [email]))
      .rows[0];
    assert.ok(userRow, `Expected registered user ${email} in PostgreSQL`);
    const otp = sentOtps.get(email);
    assert.ok(otp, `Expected captured OTP for ${email}`);

    await responsive('otp', false);
    const digits = page.locator('input[inputmode=numeric]');
    for (let i = 0; i < 6; i++) await digits.nth(i).fill(otp[i]);
    await action('/auth/verify-email', () => button('Verify account').click());
    await page.waitForURL(V1_URL + '/dashboard');
    await page.getByText('Global Insights').waitFor();
    // The globe mounts lazily after the overview response and loads its fixture.
    await page.waitForTimeout(2000);
    await page.waitForLoadState('networkidle');
    assert.equal(
      (await dbPool.query('select is_verified from users where id=$1', [userRow.id])).rows[0].is_verified,
      true,
    );
    record('registration', true);

    // Also get a direct API token for DB assertions & helper operations
    const loginApi = await fetch(`${API_URL}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(loginApi.status, 200);
    const { token: userToken, user: loggedUser } = await loginApi.json();
    assert.ok(userToken);

    if (IS_CLOUD) {
      assert.equal(loggedUser.plan, 'nano', 'New Cloud account must receive nano');
      record('Cloud default Nano plan', true, `plan=${loggedUser.plan}`);
    } else {
      assert.equal(loggedUser.plan, null, 'Community account must have null plan');
      record('Community null plan (no commercial quotas)', true);
    }

    // --- Projects, Origins & Limits ---
    const api = async (path, status = 200, body, token = userToken, method = body ? 'POST' : 'GET') => {
      const res = await fetch(API_URL + '/api/v1' + path, {
        method,
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(body),
      });
      assert.equal(res.status, status, path);
      return res.json();
    };
    const rows = async (sql, ...args) => (await dbPool.query(sql, args)).rows;
    await go(V1_URL + '/dashboard/projects');
    const create = async (name, status) => {
      await button('New Project').click();
      await page.getByPlaceholder('my-portfolio').fill(name);
      await page.getByPlaceholder(/https:\/\/example.com/).fill(trackedOrigin);
      if (name === 'browser-one') {
        await page.setViewportSize({ width: 360, height: 800 });
        await button('Create Project').scrollIntoViewIfNeeded();
        const box = await button('Create Project').boundingBox();
        assert.ok(box && box.x >= 0 && box.x + box.width <= 360 && box.y + box.height <= 800);
        await snap('project-dialog-360x800');
        await page.setViewportSize({ width: 1280, height: 800 });
      }
      return action('/projects', () => button('Create Project').click(), status);
    };
    const project = await create('browser-one', 201);
    const projectId = project.id,
      path = '/projects/' + projectId,
      detail = '/dashboard/projects/browser-one';
    trackedTrackingId = project.tracking_id;
    assert.ok(trackedTrackingId);
    await page.getByText('browser-one', { exact: true }).first().waitFor();
    if (!IS_CLOUD) {
      await create('browser-two', 201);
      // The POST resolves before Projects finishes reloading both overview cards.
      await page.getByText('browser-two', { exact: true }).first().waitFor();
    }
    if (IS_CLOUD) {
      const second = await api('/projects', 403, { name: 'browser-two' });
      assert.equal(second.code, 'PROJECT_LIMIT_REACHED');
      assert.match(second.error, /limit/i);
      await page.getByText('Quota reached', { exact: true }).waitFor();
      assert.ok(await button('New Project').isDisabled());
    }
    assert.equal(
      (await rows('select id from projects where user_id=$1', userRow.id)).length,
      IS_CLOUD ? 1 : 2,
    );
    assert.equal((await api(path)).id, projectId);
    assert.equal((await rows('select id from project_origins where project_id=$1', projectId)).length, 1);
    record('projects', true);
    await page.waitForLoadState('networkidle');
    const [origin] = await api(path + '/origins');
    assert.equal(origin.origin, trackedOrigin);
    verificationFile = origin.instructions.file;
    assert.equal(new URL(verificationFile.url).origin, trackedOrigin);
    await api(path + '/origins/' + origin.id + '/verify', 200, { method: 'file' });
    verificationFile = undefined;
    assert.equal((await api(path + '/origins'))[0].status, 'verified');

    // --- Visit Tracked Website in Independent Browser Context ---
    const waitUntil = async (predicate) => {
      for (let i = 0; i < 80; i++) {
        if (await predicate()) return;
        await page.waitForTimeout(100);
      }
      throw new Error('Condition timed out');
    };
    await go(V1_URL + detail);
    const room = () => backendServer.io.sockets.adapter.rooms.get('project_' + projectId);
    await waitUntil(() => room()?.size === 1);
    const original = [...room()][0];
    const socket = backendServer.io.sockets.sockets.get(original);
    assert.equal(socket.conn.transport.name, 'websocket');
    const connection = page.locator('footer [role=status]');
    await connection.getByText('Connected', { exact: true }).waitFor();
    const refreshes = [];
    const countRefresh = (request) => {
      if (
        request.url() === API_URL + '/api/v1/analytics/projects/' + projectId + '/overview' &&
        request.method() === 'GET'
      )
        refreshes.push(request.method());
    };
    page.on('request', countRefresh);
    const total = async (n) =>
      page.waitForFunction(
        (expected) => document.querySelectorAll('.wp-kpi-value')[1]?.textContent.trim() === String(expected),
        n,
      );
    const visitorCtx = await monitored();
    const visitorPage = await visitorCtx.newPage();
    await visitorPage.goto(`${trackedOrigin}/`, { waitUntil: 'networkidle' });
    await total(1);
    assert.equal(refreshes.length, 1);
    await new Promise((r) => backendServer.io.close(r));
    assert.equal(socket.connected, false);
    await connection.getByText('Disconnected', { exact: true }).waitFor();
    backendServer = await startBackend();
    await waitUntil(() => room()?.size === 1);
    await connection.getByText('Connected', { exact: true }).waitFor();
    assert.ok(!room().has(original));
    assert.equal((await api('/auth/session')).authenticated, true);
    await visitorPage.goto(`${trackedOrigin}/pricing`, { waitUntil: 'networkidle' });
    await total(2);
    await visitorPage.click('#fire-evt');
    await total(3);
    page.off('request', countRefresh);
    assert.equal(refreshes.length, 3);
    assert.equal(room().size, 1);
    record('restart', true, 'One WebSocket project subscription and three overview refreshes for three hits');
    await visitorCtx.close();

    // Verify persisted metrics in PostgreSQL
    const pvCount = (
      await dbPool.query('SELECT count(*)::int AS n FROM page_views WHERE project_id=$1', [projectId])
    ).rows[0].n;
    const evtCount = (
      await dbPool.query('SELECT count(*)::int AS n FROM events WHERE project_id=$1', [projectId])
    ).rows[0].n;
    assert.deepEqual([pvCount, evtCount], [2, 1]);
    assert.equal(
      (
        await rows(
          `select s.id from sessions s join page_views p on p.session_id=s.id and p.visitor_id=s.visitor_id
      join events e on e.session_id=s.id and e.visitor_id=s.visitor_id where s.project_id=$1 and e.event_name='signup_click'`,
          projectId,
        )
      ).length,
      2,
    );
    if (IS_CLOUD) assert.equal((await api('/usage')).totalViews, 3);
    await settle();
    await page.reload({ waitUntil: 'networkidle' });
    await total(3);
    const startupReads = [];
    const observeStartup = request => {
      if (request.method() === 'GET' && request.url().startsWith(API_URL + '/api/v1/')) {
        const url = new URL(request.url());
        if (['/dashboard-ranges', '/auth/me', '/projects', '/usage', '/alpha/features', '/audit-logs'].some(path => url.pathname.endsWith(path))) {
          startupReads.push(url.pathname + url.search);
        }
      }
    };
    page.on('request', observeStartup);
    await page.goto(V1_URL + '/dashboard', { waitUntil: 'networkidle' });
    await total(3);
    page.off('request', observeStartup);
    const offset = await page.evaluate(() => -new Date().getTimezoneOffset());
    assert.deepEqual(startupReads, ['/api/v1/analytics/dashboard-ranges?initial=1&offset=' + offset]);
    const latency = await page.evaluate(path => performance.getEntriesByType('resource')
      .find(r => r.name.endsWith(path)).duration, startupReads[0]);
    const ready = await page.evaluate(() => performance.getEntriesByName('webpulse:dashboard-data-ready')[0]?.startTime);
    assert.ok(ready >= latency);
    console.log('Dashboard first read / navigation to data (ms)', Math.round(latency), Math.round(ready));
    record(
      'tracking',
      true,
      'Two pageviews and one signup_click in one visitor session, dashboard total 3 after reload' +
        (IS_CLOUD ? ', usage 3' : ''),
    );
    const memberEmail = 'member-' + EDITION + '@example.test';
    const invitation = { email: memberEmail, role: 'viewer' };
    const members = path + '/members';
    record('Vite frontends startup', true, `${V1_PORT} (v1), ${MKT_PORT} (marketing)`);
    if (IS_CLOUD) {
      assert.equal((await api(members, 403, invitation)).code, 'TEAM_LIMIT_REACHED');
      const denied = await fetch(API_URL + '/api/v1/projects', {
        headers: { Authorization: 'Bearer ' + userToken, 'X-WebPulse-App': 'v2_beta' },
      });
      assert.equal(denied.status, 403);
      assert.doesNotMatch(await denied.text(), /browser-one/i);
      record('Nano restricted', true);
      if (hosted) {
        try {
          const checkBeta = async (paid) => {
            const response = await fetch(API_URL + '/api/v1/projects', {
              headers: { Authorization: 'Bearer ' + userToken, 'X-WebPulse-App': 'v2_beta' },
            });
            assert.equal(response.status, paid ? 200 : 403);
            if (paid) assert.ok((await response.json()).some((item) => item.id === projectId));
            else assert.doesNotMatch(await response.text(), /browser-one/i);
          };
          await hostedCheckout({
            v1Url: V1_URL,
            page,
            go,
            button,
            api,
            action,
            rows,
            record,
            receipts,
            waitUntil,
            checkBeta,
            email,
          });
          assert.ok(
            summary.checkoutObservations.some((event) => event.kind === 'POST consent HTTP 200'),
            'Expected successful test checkout consent',
          );
        } catch (error) {
          record(
            'Hosted checkout',
            false,
            error.name + ' ' + error.stack?.split('\n').find((l) => l.includes('at hostedCheckout')),
          );
        }
      }
      await rows("update users set plan='pro' where id=$1", userRow.id);
      assert.equal((await api('/auth/session')).user.plan, 'pro');
    } else await api('/payment/downgrade', 503, { planId: 'nano' });
    record('billing', true, IS_CLOUD ? 'Pro fixture only' : 'Disabled');
    const routes = [
      ['/dashboard', 'Global Insights', /Traffic momentum|Live geography|Total events/i],
      ['/dashboard/projects', 'Your Projects', /browser-one/i],
      [detail, 'browser-one', /Live visitors/i],
      [detail + '/analytics', 'browser-one', /CSV/i],
      [detail + '/integration', 'browser-one', /Copy snippet/i],
      ['/dashboard/api-key', 'API Keys & Tracking IDs', /Project tracking IDs/i],
      ['/dashboard/activity', 'Activity Log', /Monitor|telemetry|Logs/i],
      ['/dashboard/settings', 'Account Settings', /Profile/i],
      ...(IS_CLOUD ? [['/dashboard/billing', 'Billing & Subscription', /Pro/i]] : []),
      [detail + '/settings', 'browser-one', /Project Information/i],
    ];
    for (const [route, heading, content] of routes) {
      await go(V1_URL + route);
      const validate = async () => {
        if (route === '/dashboard') await total(3);
        assert.equal(await page.locator('a[href^="' + V2_URL + '"]').count(), 0);
        if (route === '/dashboard/billing') assert.doesNotMatch(await page.locator('body').innerText(), /\bBeta\b/i);
        checkRoute(
          page.url(),
          V1_URL + route,
          await page.getByRole('heading', { name: heading, exact: true }).first().isVisible(),
          await page.getByText(content).filter({ visible: true }).first().isVisible(),
        );
        assert.doesNotMatch(
          await page.locator('body').innerText(),
          /Something went wrong|Failed to load|Loading\.\.\./i,
        );
        if (route === '/dashboard/settings')
          assert.match(await button('Profile').getAttribute('class'), /wp-bg-active/);
        else
          assert.equal(
            await page.locator('a[aria-current=page]').first().getAttribute('href'),
            route.startsWith(detail) ? '/dashboard/projects' : route,
          );
      };
      await validate();
      if (route === '/dashboard') {
        const requests = [];
        const watch = req => {
          if (req.method() === 'GET') requests.push(new URL(req.url()).pathname);
        };
        page.on('request', watch);
        for (const [name, points] of [['Live', 30], ['24h', 24], ['7d', 7], ['30d', 30]]) {
          const selector = button(new RegExp('^' + name + '$', 'i'));
          await selector.click();
          assert.equal(await selector.getAttribute('aria-pressed'), 'true');
          await page.getByText('Recorded telemetry hits (' + name + ')', { exact: true }).waitFor();
          await page.getByText(points + ' data points', { exact: true }).waitFor();
        }
        await settle();
        page.off('request', watch);
        assert.equal(requests.some(p => p.includes('/analytics/')), false, 'Range clicks use the loaded snapshot');
        await page.locator('aside').getByRole('link', { name: 'Help & Docs' }).waitFor();
        // Selection must work even if every future analytics request is stalled.
        const hold = API_URL + '/api/v1/analytics/dashboard-ranges?offset=*';
        let release;
        const held = new Promise(resolve => { release = resolve; });
        const delay = async route => { await held; await route.continue(); };
        await page.route(hold, delay);
        try {
          for (const range of ['24h', '7d', 'Live', '7d']) {
            await button(new RegExp('^' + range + '$', 'i')).click();
            assert.ok(await page.getByText('Recorded telemetry hits (' + range + ')', { exact: true }).isVisible());
          }
          assert.ok(await page.getByText('7 data points', { exact: true }).isVisible());
        } finally {
          release();
          await page.unroute(hold, delay);
        }
      }
      if (route === detail) {
        await button('Share').click();
        const created = await action(path + '/share-token', () => button('Generate Link').click());
        const url = V1_URL + '/share/' + created.share_token;
        await page.waitForFunction(value => Array.from(document.querySelectorAll('input[readonly]'))
          .some(el => el.value === value), url);
        const guest = await monitored();
        const reportPage = await guest.newPage();
        await reportPage.goto(url);
        await reportPage.getByText('Public Report', { exact: true }).waitFor();
        await reportPage.getByText('Traffic Momentum', { exact: true }).waitFor();
        await guest.close();
        await action(path + '/share-token', () => button('Disable all links').click());
        await go(V1_URL + route);
      }
      await responsive(route === detail + '/settings' ? 'team' : route.split('/').pop());
      await validate();
      if (route.endsWith('/integration')) {
        await button('Copy snippet').click();
        assert.ok(
          await page.evaluate(
            (id) => navigator.clipboard.readText().then((s) => s.includes(id) && s.includes('<script')),
            trackedTrackingId,
          ),
        );
      }
      if (route.endsWith('/analytics')) {
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          page.getByTitle('Export CSV').click(),
        ]);
        assert.match(download.suggestedFilename(), /\.csv$/);
        assert.ok(
          readFileSync(await download.path(), 'utf8')
            .trim()
            .split('\n').length > 1,
        );
      }
      if (route === '/dashboard/settings') {
        await button('Edit').click();
        await page.getByPlaceholder('e.g. Senior Developer').fill('Fixture Analyst');
        await action('/user/profile', () => button('Save Changes').click());
        assert.equal(
          (await rows('select job_title from users where id=$1', userRow.id))[0].job_title,
          'Fixture Analyst',
        );
      }
    }
    record('routes', true);
    await button('Edit').click();
    await action(path, () => button('Save Changes').click());
    await api('/auth/register', 201, { name: 'Member Tester', email: memberEmail, password });
    await waitUntil(() => sentOtps.has(memberEmail));
    await api('/auth/verify-email', 200, { email: memberEmail, code: sentOtps.get(memberEmail) });
    const viewer = (await api('/auth/login', 200, { email: memberEmail, password })).token;
    await api(members, 404, invitation, viewer);
    const scoped = '/analytics/overview?projectId=' + projectId;
    await api(scoped, 404, undefined, viewer);
    await api(members, 400, { email: 'invalid' });
    const invites = () => rows('select status from project_invitations where project_id=$1', projectId);
    assert.deepEqual(await invites(), []);
    await page.getByPlaceholder('teammate@company.com').fill(memberEmail);
    const invite = await action(members + '/invite', () => button('Invite').click(), 201);
    await api(members, 409, invitation);
    assert.deepEqual(await invites(), [{ status: 'pending' }]);
    const accept = '/projects/invitations/' + invite.inviteToken + '/accept';
    await api(accept, 403, {});
    const joined = await api(accept, 200, {}, viewer);
    assert.deepEqual(await invites(), [{ status: 'accepted' }]);
    const active = () =>
      rows(
        "select role from project_members where project_id=$1 and status='active' and id=$2",
        projectId,
        joined.member.id,
      );
    assert.deepEqual(await active(), [{ role: 'viewer' }]);
    assert.equal((await api(path, 200, undefined, viewer)).isOwner, false);
    assert.equal((await api(scoped, 200, undefined, viewer)).viewsTotal, 2);
    await api(members, 403, invitation, viewer);
    const { io: openSocket } = await import('socket.io-client');
    const joinAsViewer = async () => {
      const client = openSocket(API_URL, {
        auth: { token: viewer },
        transports: ['websocket'],
        forceNew: true,
        reconnection: false,
      });
      try {
        return await client.timeout(5000).emitWithAck('join_project', projectId);
      } finally {
        client.disconnect();
      }
    };
    assert.deepEqual(await joinAsViewer(), { success: true });
    await api(members + '/' + joined.member.id, 200, undefined, userToken, 'DELETE');
    assert.deepEqual(await active(), []);
    await api(path, 404, undefined, viewer);
    await api(scoped, 404, undefined, viewer);
    assert.deepEqual(await joinAsViewer(), { error: 'UNAUTHORIZED' });
    record(
      'team',
      true,
      'Viewer accepted, then removed. API returned 404 and room join returned UNAUTHORIZED.',
    );
    await go(V1_URL + '/dashboard/settings/security');
    await api('/user/password', 400, { currentPassword: 'incorrect', newPassword }, userToken, 'PUT');
    await button('Edit').click();
    const fields = page.locator('input[type=password]');
    for (const [i, value] of [password, newPassword, newPassword].entries()) await fields.nth(i).fill(value);
    await action('/user/password', () => button('Update Password').click());
    assert.equal((await api('/auth/session')).authenticated, false);
    assert.equal(
      (
        await rows(
          'select count(*)::int n from user_sessions where user_id=$1 and revoked_at is null',
          userRow.id,
        )
      )[0].n,
      0,
    );
    await api('/auth/login', 401, { email, password });
    assert.deepEqual(notifications, [email]);
    record(
      'password',
      true,
      'Incorrect current password rejected, zero active sessions, old login rejected, one notification',
    );
    await go(V1_URL + '/login');
    await responsive('login', false);
    if (!process.argv.includes('--diagnostic')) {
      const surfaces = new Set(summary.surfaces.map((sample) => sample.key));
      const labels = [
        'marketing',
        'pricing',
        'docs',
        'register',
        'otp',
        'login',
        ...(includeBeta ? ['beta'] : []),
        'dashboard',
        'projects',
        'browser-one',
        'analytics',
        'integration',
        'api-key',
        'activity',
        'settings',
        'team',
      ];
      if (IS_CLOUD) labels.push('billing');
      for (const label of labels)
        for (const theme of ['dark', 'light'])
          for (const vp of VIEWPORTS) assert.ok(surfaces.has(`${label}-${theme}-${vp.name}`), label);
      record('responsive', summary.overflows.length === 0, surfaces.size + ' samples');
    }
    await page.fill('input[type=email]', email);
    await page.fill('input[type=password]', newPassword);
    await page.locator('button[type=submit]').click();
    await page.waitForURL(V1_URL + '/dashboard');
    await page.getByRole('heading', { name: 'Global Insights' }).waitFor();
    await total(3);
    await page.waitForTimeout(2000);
    await page.waitForLoadState('networkidle');
    await page.locator('header .group:has-text("Sign out") > button').hover();
    await settle();
    await action('/auth/logout', () => button('Sign out').click());
    await page.waitForURL('**/login**');
    await page.getByRole('heading', { name: 'Welcome back' }).waitFor();
    await page.waitForLoadState('networkidle');
    record('logout', true);
    if (audit) record('accessibility', audit.finish());
  } finally {
    globalThis.fetch = realFetch;
    if (browser) await browser.close().catch(() => {});
    killProc(viteV1);
    killProc(viteMkt);
    if (backendServer?.io) backendServer.io.close();
    if (backendServer?.httpSrv) {
      backendServer.httpSrv.closeAllConnections?.();
      await new Promise((r) => backendServer.httpSrv.close(r));
    }
    if (trackedSite) await new Promise((r) => trackedSite.close(r));
    await database?.close();
  }
}

const report = {
  includeBeta,
  audit: process.argv.includes('--audit'),
  hosted: IS_CLOUD && Boolean(process.env.WP_TEST_CHECKOUT_FILE),
  edition: EDITION,
  startedAt: new Date().toISOString(),
  surfaces: [],
  steps: [],
  consoleErrors: [],
  checkoutObservations: [],
  pageErrors: [],
  networkFailures: [],
  blockedProductionAttempts: [],
  overflows: [],
  screenshots: [],
  passed: false,
};
const persist = () => writeFileSync(join(EVIDENCE_DIR, 'results.json'), JSON.stringify(report, null, 2));
persist();
try {
  await run();
} catch (error) {
  report.failure = {
    name: error.name,
    code: error.code,
    location: error.stack?.split('\n').find((l) => l.includes('test-browser-acceptance.mjs:')),
  };
  console.error(report.failure);
} finally {
  report.finishedAt = new Date().toISOString();
  finish(report);
  persist();
  console.log('Passed', report.passed, 'Missing', report.missing);
}
