/**
 * Session state for the V1 Stable console.
 *
 * The session token itself is delivered by the API as an HttpOnly cookie and
 * is never readable from page scripts. What the browser keeps is only a
 * non-sensitive flag saying "this browser has a session", used to decide
 * whether to render the dashboard or the sign-in screen. The API is still the
 * authority: a request without a valid cookie is rejected with 401.
 */
import { TRUSTED_HOSTS } from '@webpulse/constants';
import {
    getSafeReturnUrl,
    getCanonicalAppUrl as sharedGetCanonicalAppUrl,
} from '@webpulse/utilities';

export const SESSION_FLAG = 'webpulse:session';
export const SESSION_EVENT = 'webpulse:session-changed';
export { TRUSTED_HOSTS, getSafeReturnUrl };
const LOGOUT_GUARD_KEY = 'webpulse:logged_out_at';
let loggingOut = false;

function emitSessionChange() {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(SESSION_EVENT));
    }
}

export function clearLoggedOut() {
    try {
        sessionStorage.removeItem(LOGOUT_GUARD_KEY);
    } catch {
        /* storage unavailable — ignore */
    }
}

export function setSession() {
    loggingOut = false;
    clearLoggedOut();
    try {
        localStorage.setItem(SESSION_FLAG, '1');
    } catch {
        /* storage unavailable — the API cookie still carries the session */
    }
    emitSessionChange();
}

export function clearSession() {
    try {
        localStorage.removeItem(SESSION_FLAG);
    } catch {
        /* storage unavailable — ignore */
    }
    emitSessionChange();
}

export function markLoggedOut() {
    clearSession();
    try {
        sessionStorage.setItem(LOGOUT_GUARD_KEY, String(Date.now()));
    } catch {
        /* storage unavailable — ignore */
    }
}

export function wasJustLoggedOut(maxAgeMs = 10000) {
    try {
        const raw = sessionStorage.getItem(LOGOUT_GUARD_KEY);
        if (!raw) return false;
        const ts = Number(raw);
        if (!Number.isFinite(ts) || Date.now() - ts > maxAgeMs) {
            sessionStorage.removeItem(LOGOUT_GUARD_KEY);
            return false;
        }
        return true;
    } catch {
        return false;
    }
}

export function setLoggingOut(active) {
    loggingOut = Boolean(active);
}

export function isLoggingOut() {
    return loggingOut;
}

export function isAuthenticated() {
    try {
        return localStorage.getItem(SESSION_FLAG) === '1';
    } catch {
        return false;
    }
}

function readViteUrlEnv() {
    return {
        NODE_ENV: import.meta.env.PROD ? 'production' : undefined,
        VITE_V1_APP_URL: import.meta.env.VITE_V1_APP_URL,
        VITE_V2_APP_URL: import.meta.env.VITE_V2_APP_URL,
        VITE_APP_URL: import.meta.env.VITE_APP_URL,
        VITE_MARKETING_URL: import.meta.env.VITE_MARKETING_URL,
        VITE_API_URL: import.meta.env.VITE_API_URL,
        VITE_CDN_URL: import.meta.env.VITE_CDN_URL,
    };
}

/**
 * Helper to determine default base URL based on runtime environment.
 */
export function getCanonicalAppUrl(type = 'v1', options = {}) {
    return sharedGetCanonicalAppUrl(type, {
        ...options,
        env: options.env ?? readViteUrlEnv(),
    });
}
