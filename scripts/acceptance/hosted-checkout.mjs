import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

export function testCredentials(file) {
  const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } = parseEnv(readFileSync(file, 'utf8'));
  assert.ok(/^rzp_test_[a-z0-9]+$/i.test(RAZORPAY_KEY_ID) && RAZORPAY_KEY_SECRET?.trim());
  return { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET };
}

export async function hostedCheckout({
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
}) {
  const root = 'http://127.0.0.1:5173/dashboard';
  const orderIds = new Set();
  // Project creation, tracking, the restart and Nano gate share the same
  // account and rolling 30-request budget. Start checkout in a fresh minute.
  // Do not change the real limiter or retry any HTTP error.
  await page.waitForTimeout(61000);
  for (const scenario of ['cancel', 'failure', 'success']) {
    try {
      // Cancellation leaves the billing page usable without another full load.
      if (scenario !== 'failure') await go(root + '/billing');
      assert.equal(page.url(), root + '/billing');
      assert.equal((await api('/auth/session')).user.plan, 'nano');
      page.setDefaultTimeout(25000);
      const { order, keyId } = await action('/payment/order', () => button('Upgrade to Pro').click());
      assert.ok(keyId === process.env.RAZORPAY_KEY_ID && keyId.startsWith('rzp_test_'));
      assert.ok(order.id && !orderIds.has(order.id));
      orderIds.add(order.id);
      record('Test order ' + scenario, true);
      const frame = () =>
        page.frames().find((f) => new URL(f.url() || 'about:blank').hostname === 'api.razorpay.com');
      await waitUntil(frame);
      const f = frame();
      const mobile = f.locator('input[placeholder="Mobile number"]');
      const dismiss = async () => {
        // The provider sometimes places the close label on an SVG with pointer-events:none.
        // Hit-test its containing button and use the actual mouse, including confirmation.
        const cancelled = page
          .getByText('Checkout cancelled. Your plan has not changed.', { exact: true })
          .first();
        const targets = await f.evaluate(() => {
          const matches = document.querySelectorAll(
            '[data-testid*="close" i],[aria-label*="close" i],[title*="close" i],.close,#close,[class*="close-button"],[data-icon="close"]',
          );
          return Array.from(matches, (el) => {
            const button = el.closest('button, [role=button]') || el;
            const r = button.getBoundingClientRect();
            const x = r.left + r.width / 2,
              y = r.top + r.height / 2;
            const hit = document.elementFromPoint(x, y);
            if (!hit || !r.width || !r.height || !(button.contains(hit) || hit.contains(button))) return null;
            return { x, y };
          })
            .filter(Boolean)
            .sort((a, b) => b.x - a.x);
        });
        const box = await f.frameElement().then((el) => el.boundingBox());
        if (targets.length) await page.mouse.click(box.x + targets[0].x, box.y + targets[0].y);
        else await page.mouse.click(8, 8);
        await page.waitForTimeout(500);
        if (!f.isDetached() && !(await cancelled.isVisible())) {
          const exit = f
            .getByText(/^(yes,? )?(exit|cancel|close|quit)( checkout| payment)?$/i)
            .filter({ visible: true })
            .first();
          if (await exit.count()) await exit.click({ timeout: 3000 });
        }
        await cancelled.waitFor({ timeout: 5000 });
      };
      if (scenario === 'cancel') {
        await mobile.waitFor({ timeout: 20000 });
        await page.waitForTimeout(2500);
        await dismiss();
      } else {
        const bank = f.getByText('Netbanking', { exact: true }).first();
        await mobile.or(bank).first().waitFor();
        if (await mobile.isVisible()) {
          const optionalEmail = f.getByPlaceholder(/email address/i);
          await optionalEmail.fill(email);
          await optionalEmail.blur();
          assert.ok((await optionalEmail.inputValue()) === email);
          await mobile.pressSequentially('9000090000', { delay: 120 });
          await mobile.blur();
          await page.waitForTimeout(1200);
          await f.getByText('Continue', { exact: true }).first().click();
        }
        await f.getByText('Netbanking', { exact: true }).first().click();
        await page.waitForTimeout(1500);
        const [tab] = await Promise.all([
          page.waitForEvent('popup'),
          f.getByText('Yes Bank', { exact: true }).first().click(),
        ]);
        await tab.waitForURL(/^https:\/\/api\.razorpay\.com\//);
        if (scenario === 'failure') {
          await tab.getByText('Failure', { exact: true }).first().click();
          await page
            .getByText('Payment failed. Your plan has not changed.', { exact: true })
            .first()
            .waitFor({ timeout: 45000 });
          // Let the bank return to the retry screen before leaving billing.
          await page.waitForTimeout(6000);
        } else {
          const verified = await action('/payment/verify', () =>
            tab.getByText('Success', { exact: true }).first().click(),
          );
          assert.equal(verified.success, true);
        }
      }
      await page.waitForTimeout(2500);
      const paid = scenario === 'success';
      assert.equal((await api('/auth/session')).user.plan, paid ? 'pro' : 'nano');
      const history = await api('/payment/history');
      assert.equal(history.length, paid ? 1 : 0);
      assert.equal((await rows("select id from payments where status='paid'")).length, paid ? 1 : 0);
      if (!paid)
        assert.deepEqual(
          await rows('select status from payment_orders where provider_order_id=$1', order.id),
          [{ status: 'created' }],
        );
      await checkBeta(paid);
      record('Hosted ' + scenario, true);
      if (scenario === 'cancel' && process.argv.includes('--cancel-only')) return;
    } catch (error) {
      record(
        'Hosted ' + scenario,
        false,
        error.name + ' ' + error.stack?.split('\n').find((l) => l.includes('at hostedCheckout')),
      );
      if (!orderIds.size || scenario === 'success' || process.argv.includes('--cancel-only')) throw error;
    } finally {
      page.setDefaultTimeout(8000);
    }
  }
  await go(root + '/settings/billing');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTitle('Download Receipt').first().click(),
  ]);
  assert.equal(
    readFileSync(await download.path())
      .subarray(0, 5)
      .toString(),
    '%PDF-',
  );
  await page.getByTitle('Email Receipt').first().click();
  await waitUntil(() => receipts.length === 1);
  assert.ok(receipts[0] === email);
  await go(root + '/billing');
  page.once('dialog', (d) => d.accept());
  await action('/payment/downgrade', () => button('Downgrade to Nano').click());
  assert.equal((await api('/auth/session')).user.plan, 'nano');
  await checkBeta(false);
  record('Hosted receipt and downgrade', true);
}
