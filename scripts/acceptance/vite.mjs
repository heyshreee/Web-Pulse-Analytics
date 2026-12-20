// One child per workspace. Keep the fixture independent of developer caches and .env files.
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const [, , port, directory] = process.argv;
mkdirSync(directory);
const server = await createServer({
  envDir: directory,
  cacheDir: join(directory, 'cache'),
  optimizeDeps: { include: ['react-dom', 'react-dom/client'] },
  server: { host: '127.0.0.1', port: Number(port), strictPort: true },
});
await server.listen();
