import { isAllowedOrigin } from '../config/origins.js';
import { accountColumns } from '../utils/publicUser.js';
import { createCode, consumeCode } from '../services/verificationCode.js';
import supabase from '../config/supabase.js';
import bcrypt from 'bcryptjs';
import env from '../config/env.js';
import { generateToken, generateResetToken, verifyToken, TOKEN_PURPOSE } from '../utils/jwt.js';
import { validateEmail, validatePassword } from '../utils/validators.js';
import EmailService from '../services/email.service.js';
import { logAction } from '../services/audit.service.js';
import ActivityLogService from '../services/activity.service.js';
import sessionService from '../services/session.service.js';
import { getClientIp } from '../utils/ip.js';
import { randomUUID } from 'crypto';
import asyncHandler from '../utils/asyncHandler.js';
import AppError from '../errors/AppError.js';
import { resolveSession } from '../middlewares/auth.js';

const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days (matches JWT TTL)

/**
 * Issues a session: a signed JWT carrying purpose=session and a unique jti,
 * plus the server-side row that makes it revocable.
 */
const issueSession = async (user, req) => {
    const tokenId = randomUUID();
    const token = generateToken(user.id, { tokenId });

    const stored = await sessionService.createSession({
        userId: user.id,
        tokenId,
        purpose: sessionService.SESSION_PURPOSE.SESSION,
        userAgent: req.headers['user-agent'] || null,
        ip: getClientIp(req),
        expiresAt: new Date(Date.now() + SESSION_MAX_AGE_MS).toISOString()
    });

    if (!stored) throw new AppError(503, 'Session storage unavailable', 'SESSION_UNAVAILABLE');
    return token;
};

const getBaseCookieOptions = () => ({
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
});

const getCookieOptions = () => ({
    ...getBaseCookieOptions(),
    maxAge: SESSION_MAX_AGE_MS,
    ...(process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : {})
});

const setSessionCookie = (res, token) => {
    const options = getCookieOptions();
    // Evict any prior host-only cookie when COOKIE_DOMAIN is configured so the
    // browser does not keep two `token` cookies across subdomains.
    if (options.domain) {
        res.clearCookie('token', getBaseCookieOptions());
    }
    res.cookie('token', token, options);
};

const publicUser = (user) => ({
    id: user.id,
    email: user.email,
    name: user.name,
    plan: env.cloudMode ? user.plan : null,
    avatar_url: user.avatar_url
});

const normalizeEmail = value => typeof value === 'string' ? value.trim().toLowerCase() : '';

// Escape PostgREST pattern characters and verify the exact address before use.
async function findAccount(email, columns) {
    const pattern = email.replace(/[\\%_]/g, char => '\\' + char);
    const { data, error } = await supabase.from('users').select(columns)
        .ilike('email', pattern).limit(2);
    if (error) throw error;
    const matches = data.filter(row => normalizeEmail(row.email) === email);
    return matches.find(row => row.email === email) || (matches.length === 1 ? matches[0] : null);
}

export const register = asyncHandler(async (req, res) => {
    const { password, name } = req.body;
    const email = normalizeEmail(req.body.email);

    if (!validateEmail(email)) {
        throw AppError.badRequest('Invalid email');
    }
    if (!validatePassword(password)) {
        throw AppError.badRequest('Password must be at least 6 characters');
    }

    if (!env.resendApiKey) throw new AppError(503, 'Email delivery is unavailable', 'EMAIL_UNAVAILABLE');

    // Check if user exists
    const existingUser = await findAccount(email, 'id,email');

    if (existingUser) {
        throw AppError.badRequest('Email already registered');
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const { code: otpCode, fields } = createCode(email);
    const { data: newUser, error } = await supabase
        .from('users')
        .insert({
            email,
            password_hash: passwordHash,
            ...(env.cloudMode ? { plan: 'nano' } : {}),
            ...fields,
            is_verified: false,
            name: name
        })
        .select('id,email')
        .single();

    if (error) {
        throw error;
    }

    // Send Verification Email
    if (!await EmailService.sendVerificationEmail(newUser.email, otpCode)) {
        throw new AppError(503, 'Verification delivery failed. Request a new code.', 'EMAIL_UNAVAILABLE');
    }

    res.status(201).json({
        requireVerification: true,
        email: newUser.email,
        message: 'Registration successful. Please check your email for verification code.'
    });
});

export const login = asyncHandler(async (req, res) => {
    const { password } = req.body;
    const email = normalizeEmail(req.body.email);
    const user = validateEmail(email)
        ? await findAccount(email, accountColumns + ',is_verified,password_hash')
        : null;

    // Compare against a dummy hash when the account does not exist so the
    // response time does not reveal which addresses are registered.
    let isMatch = false;
    try {
        const hash = user?.password_hash || '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
        isMatch = await bcrypt.compare(password, hash);
    } catch {
        isMatch = false;
    }

    if (!user || !isMatch) {
        throw AppError.unauthorized('Invalid credentials');
    }

    if (!user.is_verified) {
        return res.status(403).json({ error: 'Email not verified', requireVerification: true, email: user.email });
    }

    const token = await issueSession(user, req);

    // Audit Log
    await logAction(user.id, 'USER_LOGIN');

    // Activity Log
    await ActivityLogService.log(
        null,
        user.id,
        'auth.login',
        `User logged in: ${user.email}`,
        'success',
        req.ip,
        {
            resource: '/auth/login',
            http_method: 'POST',
            http_status: 200,
            user_agent: req.headers['user-agent']
        }
    );

    // Send New Login Email
    const loginDetails = {
        time: new Date().toLocaleString(),
        ip: req.ip,
        location: 'Unknown Location',
        device: req.headers['user-agent']
    };
    EmailService.sendNewLoginEmail(user.email, loginDetails, user.name || 'User').catch(console.error);

    setSessionCookie(res, token);

    // Deliver session token via HttpOnly cookie for web browsers, and return
    // in payload for clients and mobile/API consumers.
    res.json({ token, user: publicUser(user) });
});

export const logout = asyncHandler(async (req, res) => {
    // Revoke the session server-side so the token stops working even if it
    // was copied out of the browser before sign-out.
    if (req.tokenId) {
        await sessionService.revokeSessionByTokenId(req.user.id, req.tokenId);
    }
    const { maxAge: _discard, ...clearOptions } = getCookieOptions();
    if (clearOptions.domain) {
        res.clearCookie('token', getBaseCookieOptions());
    }
    res.clearCookie('token', clearOptions);
    res.json({ message: 'Logged out successfully' });
});

export const getMe = async (req, res) => {
    res.json(req.user);
};

export const getSession = async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const result = await resolveSession(req);
    if (result.status === 503) {
        return res.status(503).json({ error: result.error });
    }
    if (!result.authenticated) {
        return res.json({ authenticated: false, user: null });
    }
    return res.json({ authenticated: true, user: result.user });
};

export const getSurfaceAccess = async (req, res) => {
    const surface = String(req.query.surface || req.headers['x-webpulse-app'] || 'v1').toLowerCase();
    const entitlements = req.user?.entitlements || {};
    const accessMap = entitlements.access || {
        marketing: true,
        v1: true,
        v2_beta: !env.cloudMode,
        alpha: !env.cloudMode
    };
    const allowed = accessMap[surface] === true;
    return res.json({
        edition: env.cloudMode ? 'cloud' : 'community',
        plan: env.cloudMode ? (req.user?.normalized_plan || req.user?.plan || 'nano') : null,
        surface,
        allowed,
        access: accessMap,
        features: entitlements.features || {},
        limits: entitlements.limits || {},
        upgradeRequired: env.cloudMode ? !allowed : false
    });
};

export const verifyEmail = asyncHandler(async (req, res) => {
    const { code } = req.body;
    const email = normalizeEmail(req.body.email);

    if (typeof code !== 'string' || !/^\d{6}$/.test(code) || !validateEmail(email)) {
        throw AppError.badRequest('Invalid or expired verification code');
    }
    const user = await consumeCode(supabase, email, code);
    const token = await issueSession(user, req);

    // Send Welcome Email
    void EmailService.sendWelcomeEmail(user.email, user.name || 'User')
        .catch(() => console.warn('Welcome email delivery failed'));

    setSessionCookie(res, token);

    res.json({
        success: true,
        message: 'Email verified successfully',
        token,
        user: publicUser(user)
    });
});

export const resendVerification = asyncHandler(async (req, res) => {
    const email = normalizeEmail(req.body.email);

    if (!email) {
        throw AppError.badRequest('Email is required');
    }

    if (!validateEmail(email)) throw AppError.badRequest('Invalid email');
    const { code: otpCode, fields } = createCode(email);
    const { data: user, error } = await supabase.from('users')
        .update(fields).eq('email', email).eq('is_verified', false)
        .select('email').maybeSingle();
    if (error) throw error;
    if (!user) return res.json({ success: true, message: 'Verification code sent' });

    // Send Verification Email
    if (!await EmailService.sendVerificationEmail(user.email, otpCode)) {
        throw new AppError(503, 'Verification delivery failed', 'EMAIL_UNAVAILABLE');
    }

    res.json({ success: true, message: 'Verification code sent' });
});

export const forgotPassword = asyncHandler(async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    if (!validateEmail(email)) throw AppError.badRequest('Valid email is required');
    if (!env.resendApiKey) throw new AppError(503, 'Email delivery is unavailable', 'EMAIL_UNAVAILABLE');

    const user = await findAccount(email, 'id,email');
    if (user) {
        void sendResetLink(user, req).catch(() => console.error('[Auth] Password reset unavailable'));
    }
    res.json({
        success: true,
        message: 'If an account exists for that address, check your email for a reset link.'
    });
});

async function sendResetLink(user, req) {
    // Generate single-use reset token and store in session store
    const resetTokenId = randomUUID();
    const resetToken = generateResetToken(user.id, { tokenId: resetTokenId });

    const stored = await sessionService.createSession({
        userId: user.id,
        tokenId: resetTokenId,
        purpose: sessionService.SESSION_PURPOSE.PASSWORD_RESET,
        userAgent: req.headers['user-agent'] || null,
        ip: getClientIp(req),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString()
    });

    const beta = process.env.V2_FRONTEND_URL || (!env.isProd && 'http://localhost:5175');
    const frontendUrl = beta && req.headers.origin === beta ? beta : env.frontendUrl;
    if (!stored) throw new AppError(503, 'Session storage unavailable', 'SESSION_UNAVAILABLE');
    const resetLink = `${frontendUrl}/reset-password?token=${resetToken}`;

    const sent = await EmailService.sendPasswordResetEmail(user.email, resetLink);
    if (!sent) {
        await sessionService.revokeSessionByTokenId(user.id, resetTokenId);
        console.error('[Auth] Password reset delivery failed');
    }
}

export const resetPassword = asyncHandler(async (req, res) => {
    const { token, password } = req.body || {};

    if (!token) {
        throw AppError.badRequest('Token is required');
    }

    if (!validatePassword(password)) {
        throw AppError.badRequest('Password must be at least 6 characters');
    }

    // Verify token
    let decoded;
    try {
        decoded = verifyToken(token);
    } catch (_err) {
        throw AppError.badRequest('Invalid or expired token');
    }

    if (decoded.purpose !== TOKEN_PURPOSE.PASSWORD_RESET) {
        throw AppError.badRequest('Invalid or expired token');
    }

    // Single-use validation via session store
    const resetRecord = await sessionService.getSession(decoded.jti);
    const usable =
        resetRecord &&
        resetRecord.user_id === decoded.id &&
        resetRecord.purpose === sessionService.SESSION_PURPOSE.PASSWORD_RESET &&
        !resetRecord.revoked_at &&
        (!resetRecord.expires_at || new Date(resetRecord.expires_at) > new Date());

    if (!usable) {
        throw AppError.badRequest('Invalid or expired token');
    }

    const userId = decoded.id;

    // Hash new password
    const passwordHash = await bcrypt.hash(password, 10);

    // Update password in DB and verify user
    const { error } = await supabase
        .from('users')
        .update({
            password_hash: passwordHash,
            is_verified: true
        })
        .eq('id', userId);

    if (error) throw error;

    // Burn the reset token and revoke all active sessions
    await sessionService.revokeSessionByTokenId(userId, decoded.jti);
    await sessionService.revokeAllSessions(userId);

    // Audit Log
    await logAction(userId, 'USER_PASSWORD_RESET');

    // Send Password Changed Email
    const { data: user } = await supabase
        .from('users')
        .select('email, name')
        .eq('id', userId)
        .maybeSingle();

    const date = new Date().toLocaleDateString();
    const time = new Date().toLocaleTimeString();
    EmailService.sendPasswordChangedEmail(user?.email || 'User', date, time, user?.name || 'User').catch(console.error);

    res.json({ success: true, message: 'Password reset successfully' });
});

let googleOAuthClientPromise = null;
const getGoogleOAuthClient = () => {
    if (!googleOAuthClientPromise) {
        googleOAuthClientPromise = import('google-auth-library')
            .then(({ OAuth2Client }) => new OAuth2Client(
                env.googleClientId,
                env.googleClientSecret,
                'postmessage'
            ))
            .catch((err) => {
                googleOAuthClientPromise = null;
                throw err;
            });
    }
    return googleOAuthClientPromise;
};

export const googleLogin = asyncHandler(async (req, res) => {
    const { token, idToken, credential, code, redirectUri } = req.body || {};
    let candidateToken = idToken || credential || token;

    if (!candidateToken && (!code || typeof code !== 'string')) {
        throw AppError.badRequest('Valid Google ID token is required');
    }

    if (code && redirectUri && redirectUri !== 'postmessage') {
        let target;
        try { target = new URL(redirectUri); } catch { throw AppError.badRequest('Invalid OAuth redirect'); }
        if (target.username || target.password || target.origin === 'null' || !isAllowedOrigin(target.origin)) {
            throw AppError.badRequest('Invalid OAuth redirect');
        }
    }
    if (!env.googleClientId) {
        throw AppError.internal('Google OAuth is not configured on the server');
    }

    const client = await getGoogleOAuthClient();
    let payload = null;

    if (!candidateToken && code && typeof code === 'string') {
        try {
            const { tokens } = await client.getToken({
                code,
                redirect_uri: redirectUri || 'postmessage',
            });
            candidateToken = tokens?.id_token || tokens?.access_token;
        } catch (exchangeErr) {
            console.error('Failed to exchange Google authorization code:', exchangeErr?.message || exchangeErr);
            throw AppError.unauthorized('Failed to exchange Google authorization code');
        }
    }

    if (!candidateToken || typeof candidateToken !== 'string') {
        throw AppError.badRequest('Valid Google ID token is required');
    }

    // If candidateToken is a JWT (3 parts separated by dots), verify cryptographically
    if (candidateToken.split('.').length === 3) {
        try {
            const ticket = await client.verifyIdToken({
                idToken: candidateToken,
                audience: env.googleClientId,
            });
            payload = ticket.getPayload();
        } catch (jwtErr) {
            console.error('Google ID token verification failed:', jwtErr?.message || jwtErr);
            throw AppError.unauthorized('Invalid, expired, or untrusted Google token');
        }
    } else {
        // Access token: verify audience cryptographically against Google's tokeninfo endpoint
        try {
            const tokeninfoRes = await fetch(
                `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(candidateToken)}`,
                { signal: AbortSignal.timeout(5000) }
            );
            if (!tokeninfoRes.ok) {
                throw AppError.unauthorized('Invalid Google access token');
            }
            const tokenInfo = await tokeninfoRes.json();

            // Strict audience validation: ensure token was issued for this application
            const audience = tokenInfo.aud || tokenInfo.azp;
            if (audience !== env.googleClientId) {
                console.error(`Google token audience mismatch. Expected ${env.googleClientId}, got ${audience}`);
                throw AppError.unauthorized('Google token was not issued for this application');
            }

            // Fetch profile
            const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                signal: AbortSignal.timeout(5000),
                headers: { Authorization: `Bearer ${candidateToken}` }
            });
            if (!profileRes.ok) {
                throw AppError.unauthorized('Failed to fetch Google user profile');
            }
            const profile = await profileRes.json();
            payload = {
                sub: profile.sub || tokenInfo.sub,
                email: profile.email || tokenInfo.email,
                email_verified: profile.email_verified ?? (tokenInfo.email_verified === 'true' || tokenInfo.email_verified === true),
                name: profile.name || profile.given_name || 'User',
                picture: profile.picture || null,
            };
        } catch (tokenErr) {
            if (tokenErr.isOperational) throw tokenErr;
            console.error('Google access token verification error:', tokenErr?.message || tokenErr);
            throw AppError.unauthorized('Invalid or untrusted Google token');
        }
    }

    if (!payload || !payload.email || !payload.sub) {
        throw AppError.unauthorized('Incomplete Google identity claims');
    }

    if (!payload.email_verified) {
        throw AppError.badRequest('Google email must be verified');
    }

    const email = payload.email.toLowerCase().trim();
    const name = payload.name || payload.given_name || 'User';
    const googleId = payload.sub;
    const avatar = payload.picture || null;

    const { data: linked, error: lookupError } = await supabase.from('users')
        .select(accountColumns + ',google_id').eq('google_id', googleId).maybeSingle();
    if (lookupError) throw lookupError;
    let user = linked || await findAccount(email, accountColumns + ',google_id');
    if (user?.google_id && user.google_id !== googleId) {
        throw AppError.unauthorized('Google account mismatch');
    }

    if (user) {
        if (!user.google_id) {
            const { error } = await supabase.from('users')
                .update({ google_id: googleId, is_verified: true, otp_code: null, otp_expires_at: null })
                .eq('id', user.id).select('id').single();
            if (error) throw error;
        }

        const loginDetails = {
            time: new Date().toLocaleString(),
            ip: req.ip,
            location: 'Unknown Location',
            device: req.headers['user-agent']
        };
        EmailService.sendNewLoginEmail(user.email, loginDetails, user.name || 'User').catch(console.error);
    } else {
        const { data: newUser, error } = await supabase
            .from('users')
            .insert({
                email,
                name,
                google_id: googleId,
                avatar_url: avatar,
                is_verified: true,
                ...(env.cloudMode ? { plan: 'nano' } : {}),
                password_hash: 'google_auth'
            })
            .select(accountColumns)
            .single();

        if (error) throw error;
        user = newUser;

        void EmailService.sendWelcomeEmail(user.email, user.name || 'User')
            .catch(() => console.warn('Welcome email delivery failed'));
    }

    const jwtToken = await issueSession(user, req);

    setSessionCookie(res, jwtToken);

    res.json({ token: jwtToken, user: publicUser(user) });
});

export default { register, login, logout, getMe, getSession, getSurfaceAccess, verifyEmail, resendVerification, forgotPassword, resetPassword, googleLogin };
