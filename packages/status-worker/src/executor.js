import { probe } from './probe.js';

// The scheduler owns all credentials and the job capability. Only one attempt per process.
process.once('message', async (job) => {
  const authorize = () =>
    new Promise((resolve) => {
      process.once('message', (approved) => resolve(approved === true));
      process.send('proof');
    });
  const result = await probe(job, new AbortController().signal, authorize);
  process.send(result, () => process.disconnect());
});
