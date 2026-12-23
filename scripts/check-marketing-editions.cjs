// Use local build directories. All browser requests are intercepted, including the managed origins.
const { chromium, firefox, webkit } = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const { existsSync } = require('node:fs');
const [cloudDir, customDir, ...engines] = process.argv.slice(2);
assert.ok(cloudDir && customDir, 'Expected cloud and custom marketing dist directories');
const enginesByName = { chromium, firefox, webkit };

async function checkPage(page, width) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  let base = 'http://127.0.0.1:8789';
  let dist = customDir;
  let meta = { cloudMode: false, billingEnabled: false };
  const calls = [];
  await page.routeWebSocket('**/*', () => {});
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === base) {
      const asset = url.pathname.startsWith('/assets/') ? url.pathname : 'index.html';
      const file = path.join(dist, asset);
      return existsSync(file) ? route.fulfill({ path: file }) : route.abort();
    }
    if (url.pathname === '/api/v1/meta') {
      calls.push(url.hostname);
      return route.fulfill({
        json: meta ?? {}, status: meta ? 200 : 503,
        headers: { 'access-control-allow-origin': base },
      });
    }
    if (route.request().isNavigationRequest()) return route.fulfill({ body: 'Portal fixture', contentType: 'text/html' });
    return route.fulfill({ body: '', contentType: 'text/css' });
  });
  async function go(route) {
    await page.goto(base + route);
    await page.locator('h1').first().waitFor();
  }
  await go('/pricing');
  await page.getByText(/Checkout is unavailable/).waitFor();
  const actions = page.locator('a[href*="plan="]');
  assert.equal(await actions.count(), 0);
  await page.keyboard.press('Tab');
  assert.ok(await page.evaluate(() => document.activeElement.matches(':focus-visible')));
  if (width <= 769) {
    await page.getByLabel('Open navigation menu').focus();
    await page.keyboard.press('Enter');
    await page.getByLabel('Mobile', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
  }
  assert.ok(await page.locator('a[href="https://v1-app.example.test/login"]').count());
  assert.equal(await page.locator('a[href*="v2-app.example.test"]').count(), 0);
  if ([390, 1280].includes(width)) {
    for (const state of [null, { cloudMode: true, billingEnabled: false, promotionsEnabled: true },
      { cloudMode: true, billingEnabled: true, promotionsEnabled: true }]) {
      meta = state;
      const response = page.waitForResponse(res => res.url().endsWith('/api/v1/meta'));
      await go('/pricing');
      await response;
      const coupon = page.getByText(/Have a coupon/);
      if (state?.billingEnabled) await coupon.waitFor();
      assert.equal(await coupon.count(), state?.billingEnabled ? 1 : 0);
      assert.equal(await actions.count(), state?.billingEnabled ? 4 : 0);
    }
    for (const custom of [true, false]) {
      dist = custom ? customDir : cloudDir;
      base = custom ? 'http://127.0.0.1:8789' : 'https://www.webpulseanalytics.tech';
      for (const route of ['/features', '/security', '/community', '/privacy']) {
        await go(route);
        // Route components install their canonical URL in a post-render effect.
        await page.waitForFunction(expected => {
          const link = document.querySelector('link[rel="canonical"]');
          return link && new URL(link.href).pathname === expected;
        }, route);
        const canonical = new URL(await page.locator('link[rel="canonical"]').getAttribute('href'));
        assert.ok(custom ? canonical.hostname === 'marketing.example.test'
          : ['webpulseanalytics.tech', 'www.webpulseanalytics.tech'].includes(canonical.hostname));
        assert.equal(canonical.pathname, route);
      }
      await go('/api');
      await go('/help');
      await go('/docs/getting-started');
      const body = await page.locator('body').textContent();
      const example = body.match(/<script\s+src="([^"]+)"\s+data-api="([^"]+)"/);
      assert.ok(example, 'Expected a tracker example with an API origin');
      assert.equal(new URL(example[1]).href, custom ? 'https://cdn.example.test/tracker.js' : 'https://cdn.webpulseanalytics.tech/tracker.js');
      assert.equal(new URL(example[2]).href, custom ? 'https://api.example.test/api/v1' : 'https://api.webpulseanalytics.tech/api/v1');
      await page.goto(base + '/login?source=local');
      await page.getByText('Portal fixture').waitFor();
      assert.equal(page.url(), custom ? 'https://v1-app.example.test/login?source=local'
        : 'https://app.webpulseanalytics.tech/login?source=local');
    }
  }
  assert.ok(calls.includes('api.example.test'));
  assert.deepEqual(errors, []);
}

async function run() {
  for (const engine of engines.length ? engines : ['chromium']) {
    const browser = await enginesByName[engine].launch(engine === 'chromium'
      ? { channel: 'chrome', args: ['--disable-background-networking'] } : {});
    try {
      for (const width of [390, 768, 769, 1280, 1440]) {
        const page = await browser.newPage({ viewport: { width, height: 905 }, serviceWorkers: 'block' });
        await checkPage(page, width);
        await page.close();
        console.log('Passed', engine, width);
      }
    } finally {
      await browser.close();
    }
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
