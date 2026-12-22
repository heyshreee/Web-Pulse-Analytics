import { Resolver } from 'node:dns/promises';
import { once } from 'node:events';
import { BlockList, connect, isIP } from 'node:net';
import { connect as tlsConnect } from 'node:tls';
import { request } from 'node:http';
import ipaddr from 'ipaddr.js';

// A second deny list at the socket layer covers local and provider infrastructure.
const deny = new BlockList();
for (const range of [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.168.0.0/16',
  '168.63.129.16/32',
  '224.0.0.0/3',
  '192.0.0.0/24',
  '192.88.99.0/24',
  '2001::/23',
  '2002::/16',
  'fc00::/7',
  'fe80::/10',
  'ff00::/8',
  '3fff::/20',
]) {
  const [address, bits] = range.split('/');
  deny.addSubnet(address, Number(bits), isIP(address) === 4 ? 'ipv4' : 'ipv6');
}

export function permitted(address) {
  const family = isIP(address);
  if (!family || address.includes('%') || deny.check(address, family === 4 ? 'ipv4' : 'ipv6')) return false;
  const parsed = ipaddr.parse(address);
  return parsed.range() === 'unicast' && (family === 4 || parsed.match(ipaddr.parse('2000::'), 3));
}

function target(raw) {
  if (typeof raw !== 'string' || raw.length > 2048 || !/^https?:\/\/[a-z0-9.-]+\/[^\s?#\\<>\p{Cc}]*$/u.test(raw))
    return;
  const url = new URL(raw);
  const host = url.hostname;
  if (
    isIP(host) ||
    !host.includes('.') ||
    host.length > 230 ||
    /\.(internal|local|localhost|lan|home)$/.test(host)
  )
    return;
  if (host.split('.').every((label) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return url;
}

export function peerMatches(peer, pin) {
  return permitted(peer) && ipaddr.parse(peer).toNormalizedString() === ipaddr.parse(pin).toNormalizedString();
}

export async function secure(socket, servername, signal, ca = undefined) {
  const stream = tlsConnect({ socket, servername, rejectUnauthorized: true, ca });
  try {
    await once(stream, 'secureConnect', { signal });
    return stream;
  } catch (error) {
    stream.destroy();
    throw error;
  }
}

// Use the already connected, peer-checked stream. No agents, redirects, second lookup or proxy.
export async function readHttp(socket, url, expected, signal, delivery = undefined, inspect = undefined) {
  const req = request({
    createConnection: () => socket,
    host: url.hostname,
    method: delivery ? 'POST' : 'GET',
    path: url.pathname,
    headers: { ...delivery?.headers, Host: url.hostname, Connection: 'close', 'Accept-Encoding': 'identity' },
    maxHeaderSize: 16384,
    signal,
  });
  const response = once(req, 'response', { signal });
  req.on('error', () => {}); // Aborts may also arrive after the response event.
  req.end(delivery?.body);
  const [res] = await response;
  const code = res.statusCode;
  if (code < 100 || code > 599) {
    res.destroy();
    return { outcome: 'connection' };
  }
  let bytes = 0;
  const parts = [];
  for await (const chunk of res) {
    bytes += chunk.length;
    if (bytes > 65536) return { outcome: 'oversize', code };
    if (inspect) parts.push(chunk);
  }
  if (inspect && code === expected) {
    if (!/^text\/html(?:;|$)/i.test(res.headers['content-type'] || '') || res.headers['content-encoding'])
      return { outcome: 'unexpected_document' };
    return inspect(Buffer.concat(parts).toString('utf8'), signal);
  }
  return { outcome: code === expected ? 'ok' : 'unexpected_code', code };
}

async function addresses(query) {
  try {
    return await query();
  } catch (error) {
    if (error.code === 'ENODATA') return [];
    throw error;
  }
}

export async function probe(
  job,
  signal,
  authorize,
  resolver = new Resolver({ timeout: 1500, tries: 1 }),
  dial = connect,
  delivery = undefined,
  ca = undefined,
  diagnostic = undefined,
) {
  const start = performance.now();
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(job.timeout)]);
  const cancel = () => resolver.cancel();
  deadline.addEventListener('abort', cancel, { once: true });
  let socket,
    connecting,
    phase = 'blocked';
  try {
    const url = target(job.url);
    if (!url || ((delivery || diagnostic) && url.protocol !== 'https:') || !/^[a-f0-9-]{36}$/.test(job.challenge))
      return { outcome: 'blocked' };
    const host = url.hostname;
    phase = 'dns';
    const records = await resolver.resolveTxt('_webpulse-status.' + host).catch((error) => {
      if (['ENODATA', 'ENOTFOUND'].includes(error.code)) return [];
      throw error;
    });
    if (!records.some((parts) => parts.join('') === 'webpulse-status=' + job.challenge))
      return { outcome: 'unverified' };
    const answers = (
      await Promise.all([addresses(() => resolver.resolve4(host)), addresses(() => resolver.resolve6(host))])
    ).flat();
    if (!answers.length) return { outcome: 'dns' };
    if (!answers.every(permitted)) return { outcome: 'blocked' };
    const pin = answers[0];
    deadline.throwIfAborted();
    phase = 'worker';
    if (!(await authorize())) return { outcome: 'worker' };
    deadline.throwIfAborted();
    if (diagnostic?.kind === 'dns')
      return { outcome: answers.some((a) => peerMatches(a, diagnostic.address)) ? 'ok' : 'mismatch' };
    const https = url.protocol === 'https:';
    phase = 'connection';
    socket = dial({ host: pin, port: https ? 443 : 80, blockList: deny, signal: deadline });
    connecting = AbortSignal.any([deadline, AbortSignal.timeout(3000)]);
    await once(socket, 'connect', { signal: connecting });
    if (!peerMatches(socket.remoteAddress, pin)) return { outcome: 'blocked' };
    if (diagnostic?.kind === 'tcp') return { outcome: 'ok' };
    if (https) {
      phase = 'tls';
      socket = await secure(socket, host, connecting, ca);
      if (diagnostic?.kind === 'certificate') {
        const days = Math.floor((Date.parse(socket.getPeerCertificate().valid_to) - Date.now()) / 86400000);
        if (!Number.isFinite(days)) return { outcome: 'tls' };
        return { outcome: days >= diagnostic.minimumDays ? 'ok' : 'expiring', days };
      }
    }
    connecting = undefined;
    if (delivery) {
      // DNS and TLS may outlive an approval. Hold all request bytes until the final check.
      phase = 'worker';
      socket.on('error', () => socket.destroy());
      if (!(await authorize())) return { outcome: 'worker' };
      deadline.throwIfAborted();
    }
    phase = 'connection';
    const result = await readHttp(socket, url, job.expected, deadline, delivery, diagnostic?.inspect);
    return { ...result, latency: Math.round(performance.now() - start) };
  } catch {
    if (signal.aborted) return { outcome: 'worker' };
    if (phase === 'dns' || phase === 'blocked' || phase === 'worker') return { outcome: phase };
    return {
      outcome: deadline.aborted || connecting?.aborted ? 'timeout' : phase,
      latency: Math.round(performance.now() - start),
    };
  } finally {
    deadline.removeEventListener('abort', cancel);
    resolver.cancel();
    socket?.destroy();
  }
}
