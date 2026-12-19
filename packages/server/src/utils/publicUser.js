import env from '../config/env.js';

export const accountColumns = 'id,email,name,avatar_url' + (env.cloudMode ? ',plan' : '');
export const profileColumns = accountColumns + ',bio,timezone,language,job_title,notification_preferences';

export function publicProfile(row) {
  return Object.fromEntries(profileColumns.split(',').filter(key => Object.hasOwn(row, key))
    .map(key => [key, row[key]]));
}
