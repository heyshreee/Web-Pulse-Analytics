// Pure, zero-dependency Resend operator alert sender for Supabase Edge Functions.
// Mirrors the safety contract from packages/status-worker/src/delivery/main.js:
// hardcoded sender/recipient allowlist, Idempotency-Key, redirect: 'error',
// 5 s timeout, receipt ID check, uncertain acknowledgements routed to review.

export const ALLOWED_FROM = 'noreply@webpulseanalytics.tech';
export const ALLOWED_TO = 'alerts@webpulseanalytics.tech';

export interface OperatorAlertJob {
  readonly id: string;
  readonly lease: string;
  readonly service_id: string;
  readonly service_name: string;
  readonly check_date: string;
  readonly transition: 'failure' | 'recovery';
  readonly observed_at: string;
  readonly reason_code: string | null;
  readonly recipient: string;
}

export type DeliveryOutcome = 'accepted' | 'temporary' | 'rejected' | 'uncertain';

export interface SendResult {
  readonly outcome: DeliveryOutcome;
  readonly providerMessageId: string | null;
}

export function isAllowedMailOrigin(raw: string, allowLoopback = true): boolean {
  try {
    const url = new URL(raw);
    return (
      raw === url.origin &&
      (url.origin === 'https://api.resend.com' ||
        (allowLoopback && url.protocol === 'http:' && url.hostname === '127.0.0.1'))
    );
  } catch {
    return false;
  }
}

export function formatAlertMessage(job: OperatorAlertJob): { from: string; to: [string]; subject: string; text: string } {
  if (job.recipient !== ALLOWED_TO) {
    throw new Error('Recipient is not allowlisted');
  }
  const ist = new Date(Date.parse(job.observed_at) + (5 * 60 + 30) * 60 * 1000)
    .toISOString()
    .replace('T', ' ')
    .slice(0, 19);
  const label = job.transition === 'failure' ? 'Daily check failed' : 'Daily check recovered';
  return {
    from: ALLOWED_FROM,
    to: [ALLOWED_TO],
    subject: `[WebPulse Status] ${label}: ${job.service_name}`,
    text: [
      `${label} for ${job.service_name} (${job.service_id}).`,
      `India date: ${job.check_date}`,
      `Observed at: ${job.observed_at} (${ist} IST)`,
      job.reason_code ? `Reason code: ${job.reason_code}` : null,
      '',
      'Note: This comes from a once-daily scheduled check at 00:00 IST.',
      'It makes no claim about exact outage start time or total outage duration.',
    ]
      .filter((line) => line !== null)
      .join('\n'),
  };
}

export async function sendOperatorAlert(
  job: OperatorAlertJob,
  config: { resendApiKey: string; resendOrigin?: string; allowLoopback?: boolean; fetcher?: typeof fetch },
): Promise<SendResult> {
  // Reject previously queued Beta transitions before contacting the provider.
  if (job.service_id === 'v2' || job.recipient !== ALLOWED_TO) {
    return { outcome: 'rejected', providerMessageId: null };
  }
  const origin = config.resendOrigin ?? 'https://api.resend.com';
  if (!isAllowedMailOrigin(origin, config.allowLoopback ?? true) || !config.resendApiKey) {
    return { outcome: 'rejected', providerMessageId: null };
  }
  const fetcher = config.fetcher ?? fetch;
  let body;
  try {
    body = formatAlertMessage(job);
  } catch {
    return { outcome: 'rejected', providerMessageId: null };
  }

  try {
    const response = await fetcher(`${origin}/emails`, {
      method: 'POST',
      redirect: 'error',
      credentials: 'omit',
      signal: AbortSignal.timeout(5000),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.resendApiKey}`,
        'Idempotency-Key': job.id,
      },
      body: JSON.stringify(body),
    });

    if (response.ok) {
      const data = (await response.json().catch(() => null)) as { id?: unknown } | null;
      return typeof data?.id === 'string' && data.id.length > 0 && data.id.length <= 128
        ? { outcome: 'accepted', providerMessageId: data.id }
        : { outcome: 'uncertain', providerMessageId: null };
    }
    await response.body?.cancel().catch(() => {});
    if (response.status === 429) {
      return { outcome: 'temporary', providerMessageId: null };
    }
    if ([400, 401, 403, 422].includes(response.status)) {
      return { outcome: 'rejected', providerMessageId: null };
    }
    return { outcome: 'uncertain', providerMessageId: null };
  } catch {
    // Transport interruption may have happened after Resend accepted the message.
    return { outcome: 'uncertain', providerMessageId: null };
  }
}

export async function drainOperatorAlerts(options: {
  resendApiKey: string;
  resendOrigin?: string;
  allowLoopback?: boolean;
  supabaseUrl: string;
  monitorToken: string;
  maxBatch?: number;
  now?: () => string;
  fetcher?: typeof fetch;
  callRpc: (supabaseUrl: string, monitorToken: string, name: string, args: Record<string, unknown>) => Promise<unknown>;
}): Promise<{ processed: number; accepted: number; retried: number; review: number; rejected: number; quotaStopped: boolean }> {
  const maxBatch = Math.min(20, Math.max(1, options.maxBatch ?? 8));
  const now = options.now ?? (() => new Date().toISOString());
  const summary = { processed: 0, accepted: 0, retried: 0, review: 0, rejected: 0, quotaStopped: false };

  for (let i = 0; i < maxBatch; i += 1) {
    const claim = (await options.callRpc(options.supabaseUrl, options.monitorToken, 'take_operator_alert', {
      p_now: now(),
    })) as
      | (OperatorAlertJob & { quota_stopped?: boolean })
      | null;
    if (!claim) break;
    if (claim.quota_stopped) {
      summary.quotaStopped = true;
      break;
    }
    const result = await sendOperatorAlert(claim, {
      resendApiKey: options.resendApiKey,
      resendOrigin: options.resendOrigin,
      allowLoopback: options.allowLoopback,
      fetcher: options.fetcher,
    });
    await options.callRpc(options.supabaseUrl, options.monitorToken, 'finish_operator_alert', {
      p_id: claim.id,
      p_lease: claim.lease,
      p_outcome: result.outcome,
      p_provider_id: result.providerMessageId,
      p_now: now(),
    });
    summary.processed += 1;
    if (result.outcome === 'accepted') summary.accepted += 1;
    else if (result.outcome === 'temporary') summary.retried += 1;
    else if (result.outcome === 'uncertain') summary.review += 1;
    else summary.rejected += 1;
  }

  return summary;
}
