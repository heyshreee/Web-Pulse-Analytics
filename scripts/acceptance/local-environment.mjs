// Loaded before any server imports in the standalone disposable fixture processes.
// PostgREST environment variables take precedence over its generated config.
for (const name of Object.keys(process.env)) {
  if (
    /^(PGRST_|SUPABASE_|WP_(?!TEST_CHECKOUT_FILE$)|UPSTASH_|REDIS_|RESEND_|RAZORPAY_|VITE_|VERCEL|GOOGLE_|CLOUDINARY_|DATABASE_URL$|JWT_SECRET$|PGSERVICE|PGHOST|PGPORT|PGDATABASE|PGUSER|PGPASSWORD|PGOPTIONS|COOKIE_|TWILIO_|TELEGRAM_|SELF_HOSTED_|STRIPE_|LICENSE_|AUTH_SECRET$|APP_URL$|API_URL$|TRACKER_URL$|REST_JWT_SECRET$|REST_DB_PASSWORD$|POSTGRES_PASSWORD$)/i.test(
      name,
    )
  ) {
    delete process.env[name];
  }
}
process.env.NODE_ENV = 'test';
