// Vercel owns the HTTP listener and upgrades. Never launch the persistent
// listener or a retention timer from a Function.
if (process.env.WP_RUNTIME !== 'vercel-functions') {
  throw new Error('Functions are disabled until explicitly configured');
}
const { default: server } = await import('../src/server.js');
export default server;
