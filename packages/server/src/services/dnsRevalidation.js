import { Resolver } from 'node:dns/promises';
import { verifyOriginDnsTxt } from '../utils/origin.js';

// The hourly worker processes the oldest due entries first. No timers in Functions.
export async function revalidateDns(db, resolve) {
  const resolver = new Resolver({ timeout: 3000, tries: 2 });
  const lookup = resolve ?? resolver.resolveTxt.bind(resolver);
  const { data, error } = await db.from('project_origins')
    .select('id, hostname, verification_token, updated_at')
    .eq('status', 'verified').eq('verification_method', 'dns_txt')
    .lte('dns_next_check_at', new Date().toISOString())
    .order('dns_next_check_at').order('id').limit(200);
  if (error) throw error;

  let failures = 0;
  for (let start = 0; start < data.length; start += 8) {
    const results = await Promise.allSettled(data.slice(start, start + 8).map(async row => {
      const result = await verifyOriginDnsTxt(row.hostname, row.verification_token, lookup);
      const response = await db.rpc('record_dns_check', {
        p_id: row.id,
        p_updated_at: row.updated_at,
        p_result: result.verified ? 'match' : result.retry ? 'retry' : 'missing',
      });
      if (response.error) throw response.error;
    }));
    failures += results.filter(result => result.status === 'rejected').length;
  }
  if (failures) throw new Error(`DNS updates failed for ${failures} origins`);
}
