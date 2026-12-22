import { createDecipheriv } from 'node:crypto';

// The database holds only the authenticated envelope. Binding the generation
// prevents swapping a destination between consent records.
export function contact({ channel, generation, envelope }, key) {
  const data = Buffer.from(envelope, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), data.subarray(0, 12));
  decipher.setAAD(Buffer.from(channel + ':' + generation));
  decipher.setAuthTag(data.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString());
}
