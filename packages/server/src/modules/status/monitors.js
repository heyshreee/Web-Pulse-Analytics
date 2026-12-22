import { Router } from 'express';
import { isIP } from 'node:net';
import { isUuid } from '../../utils/uuid.js';
import { endpoint, integer } from './api.js';

// Syntactic checks only. Nothing here resolves a name or makes a network request.
export function targetUrl(value) {
  if (
    typeof value !== 'string' ||
    value.length > 2048 ||
    !/^https?:\/\/[a-z0-9.-]+(\/[^\s?#\\<>\p{Cc}]*)?$/u.test(value)
  )
    return false;
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  const host = url.hostname;
  return (
    !isIP(host) &&
    host.length <= 230 &&
    host.includes('.') &&
    !/\.(localhost|local|internal|home|lan)$/.test(host) &&
    host.split('.').every((label) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
  );
}

function challenge({ challenge, ...row }) {
  if (row.enabled && Date.parse(row.verified_until) > Date.now())
    return { ...row, verification: 'verified', challenge: null };
  const expired = Date.parse(row.challenge_expires_at) <= Date.now();
  return {
    ...row,
    enabled: false,
    verification: expired ? 'expired' : 'pending',
    challenge: expired ? null : challenge,
  };
}

const router = Router();
const rules = {
  targetUrl,
  intervalSeconds: (value) => [30, 60, 300].includes(value),
  expectedCode: integer(100, 599),
  timeoutMs: integer(500, 10000),
  failureThreshold: integer(2, 20),
  recoveryThreshold: integer(2, 20),
};
const handle = (action, fields = {}, required = [], format = challenge) =>
  endpoint('status_configure_api', 'monitor.' + action, fields, required, format);

router.get(
  '/pages/:id/monitors',
  handle('list', {}, [], (rows) => rows.map(challenge)),
);
router.post(
  '/monitors',
  handle('create', { ...rules, componentId: isUuid }, ['componentId', 'targetUrl', 'intervalSeconds']),
);
router.get(
  '/monitors/:id/checks',
  endpoint('status_checks_api', 'monitor.checks', {
    cursor: isUuid,
    limit: (value) => typeof value === 'string' && /^(?:[1-9][0-9]?|100)$/.test(value),
  }),
);
router.get('/monitors/:id', handle('get'));
router.patch('/monitors/:id', handle('edit', rules));
router.post('/monitors/:id/verify', handle('challenge'));
router.delete(
  '/monitors/:id',
  handle('delete', {}, [], (row) => row),
);

export default router;
