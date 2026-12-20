import { profileColumns, publicProfile } from '../utils/publicUser.js';
import { parse } from 'cookie';
import { verifyToken, TOKEN_PURPOSE } from '../utils/jwt.js';
import { isSessionActive, touchSession } from '../services/session.service.js';
import { env } from '../config/env.js';
import { resolveEntitlementPolicy } from '../services/entitlementPolicy.js';
import supabase from '../config/supabase.js';

// Legacy Cloud installations lack users.role. Cache only that schema fact,
// never a user's role or session. Retry after a minute to detect upgrades.
const cloudColumns = profileColumns + ',custom_limits';
let retryRoleAt = 0;

async function readSessionProfile(id) {
    const read = columns => supabase.from('users').select(columns).eq('id', id).single();
    if (!env.cloudMode) return read(profileColumns);

    if (Date.now() >= retryRoleAt) {
        const result = await read(cloudColumns + ',role');
        if (result.error?.code !== '42703' || result.error.message !== 'column users.role does not exist') {
            return { ...result, platformAdmin: result.data?.role === 'admin' };
        }
        retryRoleAt = Date.now() + 60_000;
    }

    return { ...await read(cloudColumns), platformAdmin: false };
}

export async function resolveSession(req) {
    try {
        // An explicit Authorization header must never fall back to an ambient cookie.
        const authorization = req.headers.authorization;
        const token = authorization !== undefined
            ? /^Bearer ([^\s]+)$/i.exec(authorization)?.[1]
            : parse(req.headers.cookie || '').token;

        if (!token) {
            return { authenticated: false, status: 401, error: 'Authentication required' };
        }

        const decoded = verifyToken(token);

        // Only session tokens authenticate requests. A password-reset token
        // is never accepted here.
        if (decoded.purpose !== TOKEN_PURPOSE.SESSION) {
            return { authenticated: false, status: 401, error: 'Invalid token' };
        }

        const tokenId = decoded.jti || null;

        const active = await isSessionActive(tokenId);
        if (active == null) {
            return { authenticated: false, status: 503, error: 'Authentication service temporarily unavailable' };
        }
        if (active === false) {
            return { authenticated: false, status: 401, error: 'Session has been revoked' };
        }

        const { data: user, error, platformAdmin } = await readSessionProfile(decoded.id);

        // PGRST116 = zero rows for `.single()`. Any other error means the
        // lookup itself failed (network blip, rate limit, upstream 5xx) —
        // signal a transient failure so clients don't hard-logout on it.
        if (error && error.code !== 'PGRST116') {
            return { authenticated: false, status: 503, error: 'Authentication service temporarily unavailable' };
        }

        if (!user) {
            return { authenticated: false, status: 401, error: 'User not found' };
        }

        // Best-effort update of last_seen_at
        if (tokenId) {
            touchSession(tokenId).catch(() => {});
        }

        const policy = resolveEntitlementPolicy(user, env.deployment);
        const enrichedUser = {
            ...publicProfile(user),
            ...(env.cloudMode ? { platformAdmin } : {}),
            normalized_plan: policy.plan_id,
            entitlements: policy,
        };

        return { authenticated: true, tokenId, user: enrichedUser };
    } catch {
        return { authenticated: false, status: 401, error: 'Invalid token' };
    }
}

export default async (req, res, next) => {
    const result = await resolveSession(req);
    if (!result.authenticated) {
        return res.status(result.status).json({ error: result.error });
    }

    req.tokenId = result.tokenId;
    req.user = result.user;
    next();
};
