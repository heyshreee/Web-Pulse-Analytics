import db from '../../config/supabase.js';
import AppError from '../../errors/AppError.js';
import asyncHandler from '../../utils/asyncHandler.js';
import { success } from '../../utils/ApiResponse.js';
import { isUuid } from '../../utils/uuid.js';

export function check(valid) {
  if (!valid) throw AppError.badRequest('Invalid status request');
}

export const text = (max) => (value) =>
  typeof value === 'string' &&
  value.trim() === value &&
  value.length > 0 &&
  value.length <= max &&
  !/[<>\p{Cc}]/u.test(value);
export const bool = (value) => typeof value === 'boolean';
export const integer = (min, max) => (value) => Number.isInteger(value) && value >= min && value <= max;
export const slug = (value) =>
  typeof value === 'string' &&
  /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(value) &&
  !['webpulse', 'platform', 'api', 'status', 'admin', 'www', 'app', 'beta', 'cdn', 'docs', 'p'].includes(value);

export function fields(input, rules, required = []) {
  check(input && typeof input === 'object' && !Array.isArray(input));
  check(Object.entries(input).every(([key, value]) => Object.hasOwn(rules, key) && rules[key](value)));
  check(required.every((key) => Object.hasOwn(input, key)));
}

export async function call(name, args) {
  const { data, error } = await db.rpc(name, args);
  if (!error && data != null) return data;
  switch (error?.code) {
    case 'PT400':
    case '23514':
    case '23502':
    case '22007':
    case '22008':
      throw AppError.badRequest('Invalid status request');
    case 'PT403':
      throw AppError.forbidden('Status access denied');
    case 'PT404':
      throw AppError.notFound('Status resource unavailable');
    case 'PT409':
    case '23505':
    case '23503':
      throw AppError.conflict('Status conflict or limit reached');
    default:
      throw new AppError(503, 'Status unavailable');
  }
}

// Actions and RPC names come exclusively from route declarations.
export function endpoint(rpc, action, rules = {}, required = [], present = (value) => value) {
  return asyncHandler(async (req, res) => {
    const read = req.method === 'GET' || req.method === 'HEAD';
    const input = read ? req.query : (req.body ?? {});
    if (read) check(req.body === undefined);
    else {
      check(!Object.keys(req.query).length);
      if (req.headers['transfer-encoding'] || Number(req.headers['content-length']) > 0) {
        check(req.is('application/json'));
      }
    }
    check(req.params.id === undefined || isUuid(req.params.id));
    fields(input, rules, required);
    if (req.method === 'PATCH') check(Object.keys(input).length);
    const data = await call(rpc, {
      p_actor: req.user.id,
      p_action: action,
      p_id: req.params.id ?? null,
      p_data: input.targetUrl ? { ...input, targetUrl: new URL(input.targetUrl).href } : input,
    });
    success(res, present(data), {}, action.endsWith('.create') ? 201 : 200);
  });
}
