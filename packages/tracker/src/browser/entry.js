import { installTracker } from './tracker.js';

var bootstrap = typeof __WEBPULSE_BOOTSTRAP__ !== 'undefined' ? __WEBPULSE_BOOTSTRAP__ : undefined;

if (typeof window !== 'undefined') {
  installTracker(
    window,
    typeof document !== 'undefined' ? document : null,
    typeof navigator !== 'undefined' ? navigator : null,
    bootstrap
  );
}
