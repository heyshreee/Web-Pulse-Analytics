import deployment from './topics/getting-started/deployment.js';
import gettingStarted from './topics/getting-started/introduction.js';
import tracking from './topics/tracking/installation.js';
import trackingEvents from './topics/tracking/events.js';
import api from './topics/api/overview.js';
import apiAuthentication from './topics/api/authentication.js';
import apiEvents from './topics/api/events.js';
import apiAnalytics from './topics/api/analytics.js';
import javascript from './topics/javascript/tracker.js';
import guides from './topics/guides/overview.js';
import guideReact from './topics/guides/react.js';
import security from './topics/security/overview.js';

export { API_DOMAIN } from '../../utils/urls';

export const docsContent = {
    deployment,
    'getting-started': gettingStarted,
    tracking,
    'tracking-events': trackingEvents,
    api,
    'api-authentication': apiAuthentication,
    'api-events': apiEvents,
    'api-analytics': apiAnalytics,
    javascript,
    guides,
    'guide-react': guideReact,
    security
};
