import { getDashboardCoordinates } from './geo.service.js';

export async function dashboardActivity(recentActivity, allowGlobe) {
    return Promise.all((recentActivity || []).map(async v => {
        const visitor = v.visitors || {};
        const city = visitor.city === 'Unknown' ? '' : visitor.city;
        const country = visitor.country === 'Unknown' ? '' : visitor.country;
        const location = [city, country].filter(Boolean).join(', ') || 'Unknown Location';

        let site = 'Unknown Site';
        let path = '/';
        try {
            const url = new URL(v.page_url);
            site = url.hostname;
            path = url.pathname;
        } catch (_e) {
            site = v.page_url || 'Unknown';
        }

        let lat = null;
        let lng = null;
        if (allowGlobe && visitor.ip_address) {
            const geo = await getDashboardCoordinates(visitor.ip_address);
            lat = geo.lat;
            lng = geo.lng;
        }

        const deviceLabel =
            visitor.device_type === 'mobile' ? 'Mobile' :
            visitor.device_type === 'tablet' ? 'Tablet' :
            visitor.device_type === 'desktop' ? 'Desktop' :
            (visitor.device_type || 'Desktop');

        return {
            id: v.id,
            type: 'view',
            location,
            ...(allowGlobe ? { lat, lng } : {}),
            site,
            path,
            title: v.title,
            device: deviceLabel,
            browser: visitor.browser || 'Unknown',
            os: visitor.os || 'Unknown',
            timestamp: v.created_at
        };
    }));
}
