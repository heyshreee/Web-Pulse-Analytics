import bcrypt from 'bcryptjs';
import { validateEmail } from '../packages/server/src/utils/validators.js';

// Pipe only to the private database operator script. Never print the hash to a terminal.
if (process.stdin.isTTY || process.stdout.isTTY) throw new Error('Use the documented private account pipeline');
const input = [];
for await (const chunk of process.stdin) input.push(chunk);
const [operation, email, password, ...extra] = Buffer.concat(input).toString().split(/\r?\n/);
if (!['create', 'reset'].includes(operation) || !validateEmail(email) || /[\x00-\x1f]/.test(email) ||
    extra.length !== 1 || extra[0] !== '' || !/^[!-~]{16,72}$/.test(password || '') ||
    !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
  throw new Error('Expected an operation, email and strong 16–72 character printable ASCII password');
}
const hash = await bcrypt.hash(password, 12);
process.stdout.write([operation, email, hash, ''].join('\n'));
