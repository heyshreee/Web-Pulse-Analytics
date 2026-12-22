import { createHash, createHmac, createCipheriv, randomUUID, randomBytes } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { windowStore } from '../../services/windowStore.js';
import AppError from '../../errors/AppError.js';
import asyncHandler from '../../utils/asyncHandler.js';
import { success } from '../../utils/ApiResponse.js';
import { check, fields, slug, bool, call } from './api.js';

export function notificationsEnabled() {
  return (
    process.env.WP_STATUS_NOTIFICATIONS === 'true' &&
    /^[a-f0-9]{64}$/.test(process.env.WP_STATUS_CONTACT_KEY || '')
  );
}
export function enabled(_req, _res, next) {
  if (!notificationsEnabled()) return next(AppError.notFound('Status unavailable'));
  next();
}

const digest = (value) => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('base64url');
export function protect(channel, address, details) {
  const key = Buffer.from(process.env.WP_STATUS_CONTACT_KEY, 'hex');
  const generation = randomUUID();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(channel + ':' + generation));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify({ address, ...details })), cipher.final()]);
  return {
    generation,
    addressKey: createHmac('sha256', key)
      .update('address:' + channel + ':' + address)
      .digest('hex'),
    envelope: Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64'),
  };
}
export function registration({ email, updates = true, maintenance = true }) {
  const address = email.trim().toLowerCase();
  const verify = token(),
    unsubscribe = token();
  return {
    ...protect('email', address, { verify, unsubscribe }),
    verify: digest(verify),
    unsubscribe: digest(unsubscribe),
    masked: address[0] + '***@' + address.split('@')[1][0] + '***',
    updates,
    maintenance,
  };
}

export const consentLimit = rateLimit({
  store: windowStore('status-consent'),
  limit: 20,
  windowMs: 60000,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, error: 'Too many status requests', code: 'RATE_LIMITED' },
});
function email(value) {
  return (
    typeof value === 'string' &&
    value.length <= 254 &&
    /^[a-z0-9_+%'-]+(?:\.[a-z0-9_+%'-]+)*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(value) &&
    value.split('@')[0].length <= 64 &&
    value
      .split('@')[1]
      .split('.')
      .every((s) => s.length <= 63 && !s.startsWith('-') && !s.endsWith('-'))
  );
}
export const consent = (action) =>
  asyncHandler(async (req, res) => {
    check(
      slug(req.params.slug) &&
        req.is('application/json') &&
        !Object.keys(req.query).length &&
        !req.headers.cookie &&
        !req.headers.authorization &&
        !req.headers.origin,
    );
    const subscribe = action === 'subscribe';
    if (subscribe) fields(req.body, { email, updates: bool, maintenance: bool }, ['email']);
    else
      fields(req.body, { token: (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value) }, [
        'token',
      ]);
    await call('status_consent', {
      p_slug: req.params.slug,
      p_action: action,
      p_data: subscribe ? registration(req.body) : { digest: digest(req.body.token) },
    });
    success(res, { accepted: true }, {}, 202);
  });
