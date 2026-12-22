import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function execute(pool, job, signal) {
  signal.throwIfAborted();
  return new Promise((resolve) => {
    const child = fork(new URL('./executor.js', import.meta.url), [], {
      execArgv: [
        '--permission',
        ...['./', '../../../node_modules/ipaddr.js/', '../node_modules/ipaddr.js/'].map(
          (dir) => '--allow-fs-read=' + fileURLToPath(new URL(dir, import.meta.url)),
        ),
      ],
      env: process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {},
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    });
    let done = false,
      requested = false;
    const failed = () => finish({ outcome: 'worker' });
    function finish(result) {
      if (done) return;
      done = true;
      signal.removeEventListener('abort', failed);
      child.kill('SIGKILL');
      resolve(result);
    }
    signal.addEventListener('abort', failed, { once: true });
    child.once('error', failed);
    child.once('exit', failed);
    child.on('message', async (message) => {
      if (message !== 'proof') return finish(message);
      if (requested) return failed();
      requested = true;
      try {
        const {
          rows: [{ ok }],
        } = await pool.query('select wp_status.authorize($1,$2) ok', [job.id, job.token]);
        if (!done) child.send(ok);
      } catch {
        failed();
      }
    });
    const { url, challenge, expected, timeout } = job;
    child.send({ url, challenge, expected, timeout });
  });
}
