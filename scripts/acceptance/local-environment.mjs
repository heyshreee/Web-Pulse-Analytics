// Loaded before any server imports in the standalone disposable fixture processes.
// PostgREST environment variables take precedence over its generated config.
for (const name of Object.keys(process.env)) {
  if (
    /^(PGRST_|SUPABASE_|WP_(?!TEST_CHECKOUT_FILE$)|UPSTASH_|REDIS_|RESEND_|RAZORPAY_|VITE_|VERCEL|GOOGLE_|CLOUDINARY_|DATABASE_URL$|JWT_SECRET$|PGSERVICE|PGHOST|PGPORT|PGDATABASE|PGUSER|PGPASSWORD|PGOPTIONS)/i.test(
      name,
    )
  ) {
    delete process.env[name];
  }
}
process.env.NODE_ENV = 'test';
