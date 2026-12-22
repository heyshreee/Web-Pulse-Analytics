import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { waitForHttp, killProc } from './local-database.mjs';

async function dashboard({ browser, page, view, url, site, row, screenshot, version, org }) {
  const slug = version + '-' + view.width;
  const label = (name) => page.getByLabel(new RegExp('^' + name)).first();
  const button = (name) => page.getByRole('button', { name, exact: true }).first().click();
  const see = (text) => page.getByText(text, { exact: true }).first().waitFor();
  const target = site + '/p/' + slug;
  page.setDefaultTimeout(9000);
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto(url + '/dashboard/status', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await label('Organization').waitFor({ timeout: 30000 });
  if (view.width > 1000) {
    for (const route of ['', '/projects', '/billing', '/status'])
      await page
        .locator('a[href="/dashboard' + route + '"]')
        .first()
        .waitFor({ state: 'attached' });
  }
  await label('Organization').selectOption({ label: 'Zephyr · owner' });
  await see('No status pages yet.');
  await label('Organization').selectOption(org);
  await label('Page name').fill('Service ' + slug);
  await label('Page slug').fill(slug);
  await button('Create draft');
  await see('Draft');
  // All simulated browsers share one loopback address. Respect the gateway's minute window.
  let draft = await fetch(target);
  if (draft.status === 429 && draft.headers.get('retry-after') === '60') {
    await new Promise((resolve) => setTimeout(resolve, 61000));
    draft = await fetch(target);
  }
  assert.equal(draft.status, 404);
  await button('Appearance');
  await label('Logo initials').fill('WP');
  await button('Save appearance');
  await see('Saved');
  await button('Components');
  await label('Component name').fill('Checkout');
  await label('Visibility').selectOption('true');
  await button('Add component');
  await see('Checkout · Public');
  await button('Monitors');
  await label('Target URL').fill('https://checkout.example.test/health');
  assert.deepEqual(
    await label('Interval')
      .locator('option')
      .evaluateAll((options) => options.map((o) => o.value)),
    ['60', '300'],
  );
  await button('Add monitor');
  await page.getByText('webpulse-status=', { exact: false }).first().waitFor();
  const m = await row(
    'select m.id,m.challenge from status_monitors m join status_pages p on p.id=m.page_id where p.slug=$1 and p.organization_id=$2',
    slug,
    org,
  );
  await see('webpulse-status=' + m.challenge);
  // The local fixture attests the matching TXT value and simulates one completed check.
  await row('select wp_status.schedule()');
  const { job } = await row('select wp_status.claim() job');
  assert.equal(job.challenge, m.challenge);
  assert.equal((await row('select wp_status.authorize($1,$2) ok', job.id, job.token)).ok, true);
  assert.equal((await row("select wp_status.complete($1,$2,'ok',200,42) ok", job.id, job.token)).ok, true);
  await button('Refresh verification');
  await see('Checkout · verified');
  await page.getByText(/42 ms/).first().waitFor();
  await screenshot(page, version + '-' + view.width);
  await button('Publish');
  await see('Published');
  await button('Subscribers');
  await button('Enable subscriptions');
  await see('Disable subscriptions');
  const publicPage = await browser.newPage({
    viewport: view,
    isMobile: view.width < 768,
    hasTouch: view.width < 768,
  });
  assert.equal((await publicPage.goto(target)).status(), 200);
  assert.equal(await publicPage.locator('h1').innerText(), 'Operational');
  assert.match(await publicPage.locator('header img').getAttribute('src'), /WP/);
  await publicPage.getByText('Subscribe to updates').click();
  await publicPage.getByLabel('Email address').fill('reader@example.test');
  await publicPage.getByRole('button', { name: 'Email me a confirmation link' }).click();
  await publicPage.getByText(/Check your inbox/).waitFor({ timeout: 6000 });
  await page
    .getByRole('navigation', { name: 'Status controls' })
    .getByRole('button', { name: 'Notifications' })
    .click();
  await page.getByText(/confirmation · pending/).waitFor();
  await button('Subscribers');
  await see('Pending');
  await button('Remove subscriber');
  await see('No records yet.');
  await button('Incidents');
  await label('Incident title').fill('Slow checkout');
  await label('Visibility').selectOption('true');
  await label('Affected components').selectOption({ label: 'Checkout' });
  await button('Open incident');
  await see('Slow checkout · investigating');
  await label('Update message').fill('We are investigating');
  await label('Internal note').fill('Internal fixture only');
  await label('Update visibility').selectOption('true');
  await button('Post update');
  await page
    .getByText(/Internal fixture only/)
    .first()
    .waitFor();
  await publicPage.reload();
  await publicPage.getByText('We are investigating').waitFor();
  assert.doesNotMatch(await publicPage.content(), /Internal fixture only/);
  for (const stage of ['identified', 'monitoring', 'resolved']) {
    await button('Mark ' + stage);
    await see('Slow checkout · ' + stage);
  }
  await label('Postmortem').fill('Private investigation draft');
  await button('Save postmortem');
  await page
    .getByText(/Private investigation draft/)
    .first()
    .waitFor();
  await publicPage.reload();
  assert.doesNotMatch(await publicPage.content(), /Private investigation draft/);
  await label('Postmortem').fill('Recovery confirmed');
  await label('Postmortem visibility').selectOption('true');
  await button('Save postmortem');
  await page
    .getByText(/Postmortem · Recovery confirmed/)
    .first()
    .waitFor();
  await publicPage.reload();
  await publicPage.getByText('Postmortem · Recovery confirmed', { exact: true }).waitFor();
  await button('Maintenance');
  await label('Window title').fill('Planned restart');
  const utc = (h) => new Date(Date.now() + h * 3600000).toISOString().slice(0, 16);
  await page.locator('[name=startsAt]').first().fill(utc(1));
  await page.locator('[name=endsAt]').first().fill(utc(2));
  await label('Visibility').selectOption('true');
  await label('Affected components').selectOption({ label: 'Checkout' });
  await button('Schedule window');
  await see('Planned restart · Public');
  await publicPage.reload();
  await publicPage.getByText('Planned restart', { exact: true }).waitFor();
  await publicPage.getByText('resolved · minor', { exact: true }).waitFor();
  assert.doesNotMatch(await publicPage.content(), /Internal fixture only/);
  await button('Settings');
  await label('Page slug').fill(slug + '-new');
  await button('Save settings');
  await page
    .locator('a[href="' + target + '-new"]')
    .first()
    .waitFor();
  assert.equal((await publicPage.reload()).status(), 404);
  assert.equal((await publicPage.goto(target + '-new')).status(), 200);
  await button('Withdraw');
  await see('Draft');
  assert.equal((await publicPage.reload()).status(), 404);
  await label('Organization').selectOption({ label: 'Zephyr · owner' });
  await see('No status pages yet.');
  assert.doesNotMatch(await page.locator('main').innerText(), /Checkout|Slow checkout|Planned restart/);
  await publicPage.close();
  await row("update status_monitors set next_due_at=now()+interval '1 hour' where id=$1", m.id);
  console.log(version, view.width, 'management passed');
}

async function checkGates({ browser, row, owner, version, url, community, api }, token) {
  const page = await browser.newPage();
  const status = url + '/dashboard/status';
  page.setDefaultTimeout(30000);
  await page.goto(url + '/login', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.locator('input[type=password]').first().waitFor();
  await page.context().addCookies([{ name: 'token', value: token, url: api, httpOnly: true }]);
  await page.addInitScript(() => localStorage.setItem('webpulse:session', '1'));
  if (!community)
    await row(
      "update users set custom_limits=jsonb_set(custom_limits,'{features,status_pages}','false') where id=$1",
      owner,
    );
  await page.goto(status, { waitUntil: 'domcontentloaded' });
  await page.waitForURL(url + '/dashboard');
  await page.locator('a[href="/dashboard/projects"]').first().waitFor({ state: 'attached' });
  assert.equal(await page.locator('a[href="/dashboard/status"]').count(), 0);
  const access = () =>
    page.request.get(api + '/api/v1/status/workspaces', {
      headers: { 'X-WebPulse-App': version === 'v2' ? 'v2_beta' : 'v1' },
    });
  assert.equal((await access()).status(), community ? 404 : 403);
  if (!community) {
    await row(
      "update users set custom_limits=jsonb_set(custom_limits,'{features,status_pages}','true') where id=$1",
      owner,
    );
    if (version === 'v2') {
      const denied = randomUUID(),
        tokenId = randomUUID();
      const { generateToken } = await import('../../packages/server/src/utils/jwt.js');
      await row(
        "insert into users(id,email,plan,custom_limits) values($1,'restricted@example.test','nano',$2)",
        denied,
        { features: { status_pages: true } },
      );
      await row(
        "insert into user_sessions(user_id,token_id,expires_at) values ($1,$2,now()+interval '1 day')",
        denied,
        tokenId,
      );
      await page
        .context()
        .addCookies([{ name: 'token', value: generateToken(denied, { tokenId }), url: api, httpOnly: true }]);
      await page.goto(status, { waitUntil: 'domcontentloaded' });
      await page.getByText('V2 Beta access is restricted', { exact: true }).waitFor();
      assert.equal((await access()).status(), 403);
    }
  }
  await page.close();
  console.log(version, community ? 'Community' : 'Cloud', 'navigation and denial passed');
}

export async function management(options) {
  const { browser, owner, views, api, site, row, version, url, fixture } = options;
  const { generateToken } = await import('../../packages/server/src/utils/jwt.js');
  const tokenId = randomUUID();
  await row(
    "insert into user_sessions(user_id,token_id,expires_at) values ($1,$2,now()+interval '1 day')",
    owner,
    tokenId,
  );
  const token = generateToken(owner, { tokenId });
  const vite = spawn(
    process.execPath,
    [resolve('scripts/acceptance/vite.mjs'), new URL(url).port, join(fixture.tempDir, version)],
    {
      cwd: resolve('packages/web-' + version),
      env: {
        ...process.env,
        NODE_ENV: 'development',
        BACKEND_URL: api,
        VITE_API_URL: api,
        VITE_SOCKET_URL: api,
        VITE_STATUS_WEB_ORIGIN: site,
      },
      stdio: 'inherit',
      windowsHide: true,
    },
  );
  try {
    await waitForHttp(url);
    if (!options.community)
      for (const view of views) {
        const page = await browser.newPage({
          viewport: view,
          isMobile: view.width < 768,
          hasTouch: view.width < 768,
        });
        await page.context().addCookies([{ name: 'token', value: token, url: api, httpOnly: true }]);
        await page.addInitScript(() => localStorage.setItem('webpulse:session', '1'));
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message.slice(0, 100)));
        page.on('response', (r) => {
          if (r.status() >= 400 && r.url().startsWith(api))
            console.log('API', new URL(r.url()).pathname, r.status());
        });
        try {
          await dashboard({ ...options, view, page });
          assert.deepEqual(errors, []);
        } catch (e) {
          await page.screenshot({ path: join(tmpdir(), 'wp-status-failure.png') });
          throw e;
        } finally {
          await page.close();
        }
      }
    await checkGates(options, token);
  } finally {
    killProc(vite);
  }
}
