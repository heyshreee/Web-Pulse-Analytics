import { createClient } from '@supabase/supabase-js';
import { databaseFetch } from './upstream.js';
import env from './env.js';

export const supabase = createClient(env.supabaseUrl, env.supabaseServiceKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
  global: {
    ...(process.env.WP_RUNTIME === 'vercel-functions' ? { fetch: databaseFetch } : {}),
    headers: { 'x-application-name': 'webpulse-backend' },
  },
});

export default supabase;
