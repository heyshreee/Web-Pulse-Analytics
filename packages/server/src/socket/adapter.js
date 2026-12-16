import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';

export async function configureAdapter(io, { socketUrl, tier }) {
  if (!socketUrl) return () => {};
  const pub = new Redis(socketUrl, { lazyConnect: true, connectTimeout: 5000, maxRetriesPerRequest: 1 });
  const sub = pub.duplicate();
  const close = () => {
    sub.disconnect();
    pub.disconnect();
  };
  for (const client of [pub, sub]) {
    client.on('error', () => console.error('[Socket] Redis connection error'));
  }
  try {
    await Promise.all([pub.connect(), sub.connect()]);
    io.adapter(createAdapter(pub, sub, { key: 'webpulse:' + tier + ':socket.io' }));
    return close;
  } catch {
    close();
    throw new Error('Cannot start distributed sockets');
  }
}
