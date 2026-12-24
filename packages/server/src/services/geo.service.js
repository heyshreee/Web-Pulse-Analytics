import { isIP } from 'node:net';

let geoipPromise = null;
const getGeoip = () => {
    if (!geoipPromise) {
        geoipPromise = import('geoip-lite')
            .then((m) => m.default || m)
            .catch((err) => {
                geoipPromise = null;
                throw err;
            });
    }
    return geoipPromise;
};

/**
 * Geo lookup
 * ----------
 * Visitor IP addresses are resolved to an approximate location. The lookup
 * runs over HTTPS — the previous provider was queried over plain HTTP, which
 * sent visitor IP addresses across the network unencrypted. An offline
 * database is used when the provider cannot be reached.
 */
const GEO_LOOKUP_URL = 'https://ipwho.is';
const GEO_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const GEO_CACHE_MAX_ENTRIES = 5000;
const geoCache = new Map();

const isLocalAddress = (ip) =>
    ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';

function place(city, country) {
    if (!/^[A-Z]{2}$/.test(country) || ['XX', 'ZZ'].includes(country)) return null;
    const name = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' }).of(country);
    if (!name) return null;
    return city && city !== 'Unknown' && /^[\p{L}\p{M} .’'-]{1,100}$/u.test(city)
        ? `${city}, ${name}` : name;
}

// Sign-in IPs must never be sent to an external geolocation provider.
export async function signInLocation(ip, headers = {}) {
    const unavailable = 'Location unavailable';
    if (!isIP(ip) || isLocalAddress(ip)) return unavailable;
    if (process.env.VERCEL === '1' && process.env.WP_RUNTIME === 'vercel-functions') {
        let city;
        try {
            city = decodeURIComponent(headers['x-vercel-ip-city'] || '').trim();
        } catch {
            // The country is still useful if the city is malformed.
        }
        const location = place(city, headers['x-vercel-ip-country']);
        if (location) return location;
    }
    try {
        const geo = (await getGeoip()).lookup(ip);
        return place(geo?.city, geo?.country) || unavailable;
    } catch {
        return unavailable;
    }
}

const getCachedGeo = (ip) => {
    const hit = geoCache.get(ip);
    if (!hit) return null;
    if (Date.now() - hit.at > GEO_CACHE_TTL_MS) {
        geoCache.delete(ip);
        return null;
    }
    return hit.value;
};

const setCachedGeo = (ip, value) => {
    if (geoCache.size >= GEO_CACHE_MAX_ENTRIES) {
        const oldest = geoCache.keys().next().value;
        if (oldest !== undefined) geoCache.delete(oldest);
    }
    geoCache.set(ip, { at: Date.now(), value });
};

const withTimeout = async (fn, ms = 3000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    try {
        return await fn(controller.signal);
    } finally {
        clearTimeout(timer);
    }
};

const fetchPublicIp = async () => {
    try {
        const response = await withTimeout((signal) =>
            fetch('https://api.ipify.org?format=json', { signal })
        );
        if (!response.ok) return null;
        const data = await response.json();
        return data?.ip || null;
    } catch {
        return null;
    }
};

const lookupRemoteGeo = async (ip) => {
    try {
        const response = await withTimeout((signal) =>
            fetch(`${GEO_LOOKUP_URL}/${encodeURIComponent(ip)}`, {
                signal,
                headers: { Accept: 'application/json' }
            })
        );
        if (!response.ok) return null;

        const data = await response.json();
        if (!data?.success) return null;

        return {
            country: data.country || 'Unknown',
            countryCode: data.country_code || (data.country && data.country.length === 2 ? data.country : 'XX'),
            region: data.region || null,
            city: data.city || 'Unknown',
            lat: typeof data.latitude === 'number' ? data.latitude : null,
            lng: typeof data.longitude === 'number' ? data.longitude : null
        };
    } catch (err) {
        if (err.name !== 'AbortError') {
            console.warn('[GeoIP] Provider lookup failed:', err.message);
        }
        return null;
    }
};

// Overview reads must not wait on the external IP providers. Prefer the
// ingestion result and use the local database on a cold dashboard instance.
export const getDashboardCoordinates = async (ip) => {
    const cached = getCachedGeo(ip);
    if (cached) return { lat: cached.lat, lng: cached.lng };
    if (ip && !isLocalAddress(ip)) {
        try {
            const geo = (await getGeoip()).lookup(ip);
            if (geo?.ll) return { lat: geo.ll[0], lng: geo.ll[1] };
        } catch {
            // A missing optional database should not block the traffic chart.
        }
    }
    return { lat: null, lng: null };
};

export const getHighAccuracyGeo = async (ip) => {
    const cached = getCachedGeo(ip);
    if (cached) return cached;

    let targetIp = ip;
    try {
        if (isLocalAddress(ip)) {
            const publicIp = await fetchPublicIp();
            if (publicIp) targetIp = publicIp;
        }

        const remote = await lookupRemoteGeo(targetIp);
        if (remote) {
            setCachedGeo(ip, remote);
            return remote;
        }
    } catch (err) {
        console.warn('[GeoIP] Lookup failed:', err.message);
    }

    try {
        const geoip = await getGeoip();
        const geo = geoip.lookup(targetIp);
        if (geo) {
            const result = {
                country: geo.country || 'Unknown',
                countryCode: geo.country || 'XX',
                region: geo.region || null,
                city: geo.city || 'Unknown',
                lat: geo.ll ? geo.ll[0] : null,
                lng: geo.ll ? geo.ll[1] : null
            };
            setCachedGeo(ip, result);
            return result;
        }
    } catch (fallbackErr) {
        console.error('[GeoIP] Fallback failed:', fallbackErr.message);
    }

    return { country: 'Unknown', countryCode: 'XX', region: null, city: 'Unknown', lat: null, lng: null };
};
