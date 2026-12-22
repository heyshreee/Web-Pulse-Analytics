import { Resolver } from 'node:dns/promises';
import { Router } from 'express';
import { validateWebhookUrl, assertSafeWebhookTarget } from '../../services/webhook.service.js';
import { isUuid } from '../../utils/uuid.js';
import { success } from '../../utils/ApiResponse.js';
import asyncHandler from '../../utils/asyncHandler.js';
import AppError from '../../errors/AppError.js';
import { fields, check, call } from './api.js';
import { protect } from './consent.js';
import { targetUrl } from './monitors.js';

export function hookRoutes(resolver = () => new Resolver({ timeout: 1500, tries: 1 })) {
  const router = Router();
  router.use((req, res, next) => {
    if (process.env.WP_STATUS_WEBHOOKS !== 'true') return next(AppError.notFound('Status unavailable'));
    check(!Object.keys(req.query).length);
    next();
  });
  const rpc = (req, action, id, data = {}) =>
    call('status_delivery_admin', { p_actor: req.user.id, p_action: 'hook.' + action, p_id: id, p_data: data });
  router.post(
    '/',
    asyncHandler(async (req, res) => {
      fields(
        req.body,
        { pageId: isUuid, url: targetUrl, secret: (v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v) },
        ['pageId', 'url', 'secret'],
      );
      const url = validateWebhookUrl(req.body.url);
      const data = await rpc(req, 'create', req.body.pageId, {
        ...protect('webhook', url, { secret: req.body.secret }),
        masked: new URL(url).hostname,
      });
      success(res, data, {}, 201);
    }),
  );
  router.post(
    '/:id/verify',
    asyncHandler(async (req, res) => {
      check(isUuid(req.params.id));
      fields(req.body ?? {}, {});
      const { host, challenge } = await rpc(req, 'challenge', req.params.id);
      const dns = resolver();
      try {
        const answers = await dns.resolveTxt('_webpulse-status.' + host);
        check(answers.some((parts) => parts.join('') === 'webpulse-status=' + challenge));
        await assertSafeWebhookTarget('https://' + host + '/', async () => {
          const lookup = async (query) =>
            query.catch((error) => {
              if (error.code === 'ENODATA') return [];
              throw error;
            });
          return (await Promise.all([lookup(dns.resolve4(host)), lookup(dns.resolve6(host))])).flat();
        });
      } catch {
        throw AppError.badRequest('Destination proof unavailable');
      } finally {
        dns.cancel();
      }
      success(res, await rpc(req, 'confirm', req.params.id, { challenge }));
    }),
  );
  return router;
}
