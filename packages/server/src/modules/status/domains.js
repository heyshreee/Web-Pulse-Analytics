import { Resolver } from 'node:dns/promises';
import { Router } from 'express';
import { isUuid } from '../../utils/uuid.js';
import { success } from '../../utils/ApiResponse.js';
import asyncHandler from '../../utils/asyncHandler.js';
import AppError from '../../errors/AppError.js';
import { check, call, fields, endpoint } from './api.js';
import { targetUrl } from './monitors.js';

export const domainsEnabled = () => process.env.WP_STATUS_DOMAINS === 'true';
const host = (v) =>
  typeof v === 'string' &&
  /^[a-z0-9.-]+$/.test(v) &&
  targetUrl('https://' + v + '/') &&
  !/(^|\.)webpulseanalytics\.tech$/.test(v);
const routed = (v) => host(v) && (process.env.WP_STATUS_TLS_HOSTS || '').split(',').includes(v);
const enabled = (_req, _res, next) => (domainsEnabled() ? next() : next(AppError.notFound('Status unavailable')));
export function domainRoutes(
  resolve = (hostname) => new Resolver({ timeout: 1500, tries: 1 }).resolveTxt(hostname),
) {
  const router = Router();
  const path = '/pages/:id/domain';
  const handle = endpoint.bind(null, 'status_domain_api');
  router.get(path, enabled, handle('domain.get'));
  router.post(path, enabled, handle('domain.request', { hostname: host }, ['hostname']));
  router.delete(path, enabled, handle('domain.detach'));
  router.post(
    path + '/verify',
    enabled,
    asyncHandler(async (req, res) => {
      check(isUuid(req.params.id) && !Object.keys(req.query).length);
      fields(req.body ?? {}, {});
      const rpc = (action, data = {}) =>
        call('status_domain_api', { p_actor: req.user.id, p_action: action, p_id: req.params.id, p_data: data });
      const { hostname, challenge } = await rpc('domain.get');
      check(routed(hostname));
      const answers = await resolve('_webpulse-domain.' + hostname).catch(() => []);
      check(answers.some((parts) => parts.join('') === 'webpulse-domain=' + challenge));
      success(res, await rpc('domain.verify', { hostname, challenge }));
    }),
  );
  return router;
}
export const domainSite = [
  enabled,
  asyncHandler(async (req, res) => {
    if (!routed(req.params.host)) throw AppError.notFound('Status unavailable');
    check(req.body === undefined && Object.keys(req.query).length <= 1);
    fields(req.query, { components: isUuid, incidents: isUuid, maintenance: isUuid });
    success(res, await call('status_domain_site', { p_host: req.params.host, p_data: req.query }));
  }),
];
