import { runtimeConfig } from '../src/config/runtime.js';
import { runCleanup } from '../src/services/cleanup.js';

if (runtimeConfig(process.env).cleanup !== 'external') {
  throw new Error('Set WP_CLEANUP_MODE=external on the API and its single scheduled worker');
}
await runCleanup();
