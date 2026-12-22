import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { gateway } from '../packages/status-web/src/server.js';

const community = process.argv.includes('community');
process.env.EDITION = community ? 'community' : 'cloud';
const { startLocalDatabase, freePort } = await import('./acceptance/local-database.mjs');
const require = createRequire(import.meta.url);
const { chromium, webkit } = require('playwright-core');
const axe = require('axe-core');
const host = '127.0.0.1';
const origin = async () => 'http://' + host + ':' + (await freePort());
const api = await origin(),
  site = await origin(),
  v1 = await origin(),
  v2 = await origin();
const fixture = await startLocalDatabase();
const db = fixture.dbPool;
const row = async (sql, ...args) => (await db.query(sql, args)).rows[0];
const servers = [];
let browser;
const views = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];
async function listen(s, url) {
  servers.push(s);
  s.listen(Number(new URL(url).port), host);
  await once(s, 'listening');
}
async function screenshot(page, key) {
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    key + ' horizontal overflow',
  );
  await page.screenshot({ path: join(tmpdir(), 'wp-status-' + key + '.png'), fullPage: true });
}
async function emailJourney(page, id, issue) {
  const { dispatch, provider } = await import('../packages/status-worker/src/delivery/main.js');
  const { createServer } = await import('node:http');
  const sink = await origin();
  const inbox = [];
  await listen(
    createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      assert.equal(req.url, '/emails');
      const message = JSON.parse(Buffer.concat(chunks).toString());
      assert.deepEqual(message.to, ['test@example.test']);
      assert.equal(message.from, 'status@example.test');
      assert.ok(req.headers['idempotency-key']);
      inbox.push(message);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: randomUUID() }));
    }),
    sink,
  );
  const transport = provider({
    WP_MAIL_ORIGIN: sink,
    WP_MAIL_TOKEN: 's'.repeat(40),
    WP_MAIL_PROVIDER: 'resend',
    WP_MAIL_FROM: 'status@example.test',
  });
  const send = () => dispatch(db, { site, key: process.env.WP_STATUS_CONTACT_KEY, ...transport });
  const flow = await browser.newPage({ viewport: views[1], isMobile: true, hasTouch: true });
  flow.setDefaultTimeout(8000);
  await row('update status_pages set subscriptions=true where id=$1', id);
  await flow.goto(site + '/p/orbit');
  await flow.getByText('Subscribe to updates').click();
  await flow.getByLabel('Email address').fill('test@example.test');
  await flow.getByRole('button', { name: 'Email me a confirmation link' }).click();
  await flow.getByText(/Check your inbox/).waitFor();
  await screenshot(flow, 'consent');
  assert.equal(await send(), true);
  const click = async (action, button, feedback) => {
    const link = inbox
      .at(-1)
      .text.split('\n')
      .find((line) => line.includes('#' + action + '='));
    assert.ok(link.startsWith(site + '/consent/orbit#'));
    await flow.goto(link);
    await flow.getByRole('button', { name: button }).waitFor();
    assert.equal(flow.url().includes('#'), false);
    await flow.getByRole('button', { name: button }).click();
    await flow.getByText(feedback).waitFor();
  };
  await click('verify', 'Confirm subscription', /Confirmation received/);
  await row(
    "insert into status_incident_updates(incident_id,sequence,visible,message) values ($1,2,true,'Fixed')",
    issue,
  );
  assert.equal(await send(), true);
  assert.match(inbox.at(-1).text, /Fixed/);
  await click('unsubscribe', 'Unsubscribe', /Unsubscribe request received/);
  await row(
    "insert into status_incident_updates(incident_id,sequence,visible,message) values ($1,3,true,'Follow-up')",
    issue,
  );
  assert.equal(await send(), false);
  assert.equal(inbox.length, 2);
  await flow.close();
  await page.reload();
  console.log('Public signup, email confirmation, approved update and unsubscribe passed');
}
async function publicJourney(org) {
  const { id } = await row(
    "insert into status_pages(organization_id,name,slug,monogram,color,published) values($1,'Orbit systems','orbit','OS','#d6edb4',true) returning id",
    org,
  );
  const { id: c } = await row(
    "insert into status_components(page_id,name,visible) values ($1,'Payments API',true) returning id",
    id,
  );
  const url = site + '/p/orbit';
  const page = await browser.newPage({ viewport: views[0] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  assert.equal((await page.goto(url)).status(), 200);
  await page.getByText('No observations yet').first().waitFor();
  assert.match(await page.title(), /Orbit systems/);
  assert.equal(await page.locator('.strip:visible .empty').count(), 90);
  const monitor = await row(
    "insert into status_monitors(page_id,component_id,target_url,interval_seconds,enabled,verified_until) values ($1,$2,'https://private.example.test/',60,true,now()+interval '1 hour') returning id",
    id,
    c,
  );
  await row(
    "insert into status_checks(monitor_id,scheduled_at,observed_at,outcome) values ($1,now()-interval '2 hours',now()-interval '2 hours','ok')",
    monitor.id,
  );
  await page.reload();
  await page.getByText(/Stale observations/).waitFor();
  assert.doesNotMatch(await page.locator('h1').innerText(), /Operational/);
  await row("insert into status_checks(monitor_id,scheduled_at,outcome) values ($1,now(),'ok')", monitor.id);
  await page.reload();
  assert.equal(await page.locator('h1').innerText(), 'Operational');
  const issue = await row(
    "insert into status_incidents(page_id,title,severity,visible) values ($1,'Payment delays','major',true) returning id",
    id,
  );
  await row('insert into status_incident_components values($1,$2,$3)', id, issue.id, c);
  await row(
    "insert into status_incident_updates(incident_id,sequence,visible,message,internal_note) values ($1,1,true,'Routing traffic to backup','Private diagnosis')",
    issue.id,
  );
  const window = await row(
    "insert into status_maintenance(page_id,title,starts_at,ends_at,visible) values ($1,'Storage upgrade',now()+interval '1 hour',now()+interval '2 hours',true) returning id",
    id,
  );
  await row(
    'insert into status_maintenance_components(page_id,maintenance_id,component_id) values($1,$2,$3)',
    id,
    window.id,
    c,
  );
  const response = await page.reload();
  assert.equal(await page.locator('h1').innerText(), 'Partial outage');
  assert.equal(await page.locator('.service .state').innerText(), 'Partial outage');
  assert.doesNotMatch(await page.content(), /Private diagnosis|private\.example/);
  await page.getByText('Routing traffic to backup').waitFor();
  await page.getByText('Storage upgrade').waitFor();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Skip to status');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('href')), '#components');
  for (const view of views) {
    await page.setViewportSize(view);
    for (const days of ['30', '60', '90']) {
      await page.getByLabel('History range').selectOption(days);
      assert.equal(await page.locator('.strip:visible i').count(), Number(days));
    }
    for (const theme of ['light', 'dark']) {
      if ((await page.locator('html').getAttribute('data-theme')) !== theme) await page.locator('#theme').click();
      await screenshot(page, 'site-' + view.width + '-' + theme);
      await page.evaluate(axe.source);
      const violations = await page.evaluate(async () =>
        (
          await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } })
        ).violations.map((v) => [v.id, v.nodes[0].target]),
      );
      assert.deepEqual(violations, []);
    }
  }
  const tag = response.headers().etag;
  assert.equal((await fetch(url, { headers: { 'If-None-Match': tag } })).status, 304);
  await emailJourney(page, id, issue.id);
  await row('update status_pages set published=false where id=$1', id);
  assert.equal((await fetch(url, { headers: { 'If-None-Match': tag } })).status, 404);
  assert.equal((await page.reload()).status(), 404);
  assert.doesNotMatch(await page.content(), /Orbit systems/);
  assert.deepEqual(errors, []);
  await page.close();
  await row('delete from status_pages where id=$1', id);
  console.log('Public website passed on desktop and mobile');
}
try {
  Object.assign(process.env, {
    CLOUD_MODE: String(!community),
    WP_STATUS_ENABLED: 'true',
    WP_STATUS_NOTIFICATIONS: 'true',
    WP_STATUS_CONTACT_KEY: randomBytes(32).toString('hex'),
    BILLING_ENABLED: 'false',
    BILLING_HOLD: 'true',
    JWT_SECRET: fixture.appJwtSecret,
    SUPABASE_URL: 'http://' + host + ':' + fixture.proxyPort,
    SUPABASE_SERVICE_KEY: fixture.serviceRoleJwt,
    FRONTEND_URL: v1,
    FRONTEND_URLS: [v1, v2].join(','),
    V2_FRONTEND_URL: v2,
    BACKEND_URL: api,
  });
  const { default: createApp } = await import('../packages/server/src/app.js');
  const { createServer } = await import('node:http');
  await listen(createServer(createApp()), api);
  await listen(gateway({ api, site }), site);
  browser = process.argv.includes('webkit')
    ? await webkit.launch()
    : await chromium.launch({
        executablePath:
          process.env.CHROME_BIN ||
          (process.platform === 'win32'
            ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
            : 'google-chrome'),
        args: [
          '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost',
          '--disable-background-networking',
        ],
      });
  const owner = randomUUID(),
    org = randomUUID();
  if (community) await row("insert into users(id,email) values($1,'local@example.test')", owner);
  else {
    await row(
      "insert into users(id,email,plan,custom_limits) values ($1,'manager@example.test','pro',$2)",
      owner,
      { features: { status_pages: true }, status: { pages: 5, monitors: 4, minInterval: 60 } },
    );
    await row("insert into organizations(id,owner_id,name) values ($1,$2,'Orbit')", org, owner);
    await row("insert into organization_members values ($1,$2,'owner','active')", org, owner);
    const second = randomUUID();
    await row("insert into organizations(id,owner_id,name) values ($1,$2,'Zephyr')", second, owner);
    await row("insert into organization_members values ($1,$2,'owner','active')", second, owner);
  }
  const { management } = await import('./acceptance/status-ui.mjs');
  const selected = process.argv[2];
  if (!community && (!selected || selected === 'public')) await publicJourney(org);
  for (const [version, url] of Object.entries({ v1, v2 })) {
    if (community || !selected || selected === version)
      await management({
        browser,
        owner,
        views,
        api,
        site,
        row,
        version,
        url,
        fixture,
        org,
        screenshot,
        community,
      });
  }
} finally {
  await browser?.close();
  for (const s of servers) {
    s.closeAllConnections();
    s.close();
  }
  await fixture.close();
}
