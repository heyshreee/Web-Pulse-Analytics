import supabase from '../config/supabase.js';
import { revalidateDns } from './dnsRevalidation.js';
import NotificationService from './notification.service.js';
import RetentionService from './retention.service.js';

export async function runCleanup() {
  const results = await Promise.allSettled([
    revalidateDns(supabase),
    NotificationService.cleanup(),
    RetentionService.cleanupExpiredData(),
  ]);
  if (results.some(result => result.status === 'rejected' || result.value === false)) {
    throw new Error('Scheduled cleanup incomplete');
  }
}

// Only a single persistent instance may own the inline timer.
export function scheduleCleanup(task = runCleanup, interval = 3600000) {
  let running;
  const timer = setInterval(() => {
    if (running) return;
    running = Promise.resolve().then(task)
      .catch(() => console.error('[Retention] Scheduled cleanup failed'))
      .finally(() => { running = undefined; });
  }, interval);
  timer.unref();
  return () => {
    clearInterval(timer);
    return running;
  };
}
