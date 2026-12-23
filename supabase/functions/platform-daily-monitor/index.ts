// Supabase Edge Function: daily WebPulse platform monitor (disabled by default).
// Triggered only via restricted bearer credential (never accepts a service key or user URLs).
import {
  DIAGNOSTIC_TARGETS,
  PUBLIC_TARGETS,
  probeAllTargets,
  validateInvocationBody,
  verifyInvocationAuth,
} from './core.ts';
import { drainOperatorAlerts } from './email.ts';

interface RuntimeEnv {
  get(key: string): string | undefined;
}

const denoEnv: RuntimeEnv = (globalThis as unknown as { Deno?: { env: RuntimeEnv } }).Deno?.env ?? {
  get: () => undefined,
};

function json(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

async function callRpc(
  supabaseUrl: string,
  apiKey: string,
  monitorToken: string,
  schema: 'wp_platform' | 'public' | 'gateway',
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const gateway = schema === 'gateway';
  const endpoint = gateway ? 'platform_daily_gateway' : name;
  const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${endpoint}`, {
    method: 'POST',
    redirect: 'error',
    credentials: 'omit',
    headers: {
      'Content-Type': 'application/json',
      'Content-Profile': gateway ? 'public' : schema,
      apikey: apiKey,
      ...(gateway ? { 'x-wp-daily-key': monitorToken } : { Authorization: `Bearer ${monitorToken}` }),
    },
    body: JSON.stringify(gateway ? { p_action: name, p_args: args } : args),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    throw new Error(`RPC ${name} failed with HTTP ${res.status}`);
  }
  return res.json();
}

export async function handleDailyMonitorRequest(
  req: Request,
  env: RuntimeEnv = denoEnv,
): Promise<Response> {
  if (req.method !== 'POST') {
    return json(405, { success: false, error: 'Method not allowed' });
  }
  if (env.get('WP_DAILY_MONITOR_ENABLED') !== 'true') {
    return json(503, { success: false, error: 'Daily monitoring is disabled', code: 'MONITOR_DISABLED' });
  }

  const invokeToken = env.get('WP_DAILY_INVOKE_TOKEN') ?? '';
  if (!verifyInvocationAuth(req.headers.get('authorization'), invokeToken)) {
    return json(403, { success: false, error: 'Forbidden', code: 'UNAUTHORIZED' });
  }

  let parsedBody: unknown = null;
  const raw = await req.text();
  if (new TextEncoder().encode(raw).byteLength > 1024) {
    return json(400, { success: false, error: 'Payload too large' });
  }
  if (raw.trim()) {
    const contentType = req.headers.get('content-type') ?? '';
    if (!contentType.toLowerCase().includes('application/json')) {
      return json(400, { success: false, error: 'Expected application/json payload' });
    }
    try {
      parsedBody = JSON.parse(raw);
    } catch {
      return json(400, { success: false, error: 'Invalid JSON payload' });
    }
  }
  const validated = validateInvocationBody(parsedBody);
  if (!validated.ok) {
    return json(400, { success: false, error: validated.error, code: 'INVALID_REQUEST' });
  }

  const scheduledAt = validated.scheduledAt ?? new Date().toISOString();
  const enableDiagnostics = env.get('WP_DAILY_DIAGNOSTICS_ENABLED') === 'true';
  const diagnosticToken = env.get('WP_PLATFORM_DIAGNOSTIC_TOKEN');
  const targets = enableDiagnostics && diagnosticToken
    ? [...PUBLIC_TARGETS, ...DIAGNOSTIC_TARGETS]
    : PUBLIC_TARGETS;

  if (validated.dryRun) {
    const results = await probeAllTargets(targets, { diagnosticToken });
    return json(200, { success: true, data: { dryRun: true, scheduledAt, results } });
  }

  const supabaseUrl = env.get('SUPABASE_URL');
  const monitorToken = env.get('WP_DAILY_DB_TOKEN');
  const supabaseApiKey = env.get('WP_DAILY_SUPABASE_ANON_KEY') ?? env.get('SUPABASE_ANON_KEY') ?? monitorToken;
  const rawSchema = env.get('WP_DAILY_DB_SCHEMA') ?? 'wp_platform';
  const dbSchema = rawSchema === 'gateway' || rawSchema === 'public' ? rawSchema : 'wp_platform';
  if (!supabaseUrl || !monitorToken || !supabaseApiKey || (dbSchema === 'gateway' && supabaseApiKey === monitorToken)) {
    return json(503, { success: false, error: 'Storage credentials not configured' });
  }
  const rpc = (name: string, args: Record<string, unknown>) =>
    callRpc(supabaseUrl, supabaseApiKey, monitorToken, dbSchema, name, args);

  const allowance = (await rpc('check_run_allowance', {
    p_now: new Date().toISOString(),
  })) as { allowed?: boolean; reason?: string };
  if (!allowance?.allowed) {
    return json(200, { success: true, data: { skipped: true, reason: allowance?.reason ?? 'quota_or_paused' } });
  }

  const lease = (await rpc('acquire_run', {
    p_scheduled_at: scheduledAt,
  })) as { acquired?: boolean; reason?: string; check_date?: string; lease_token?: string };

  if (!lease?.acquired || !lease.check_date || !lease.lease_token) {
    return json(200, { success: true, data: { skipped: true, reason: lease?.reason ?? 'not_acquired' } });
  }

  let results;
  let recorded = 0;
  try {
    results = await probeAllTargets(targets, { diagnosticToken });
    for (const r of results) {
      const ok = await rpc('record_observation', {
        p_check_date: lease.check_date,
        p_lease_token: lease.lease_token,
        p_service_id: r.serviceId,
        p_observed_at: r.observedAt,
        p_outcome: r.outcome,
        p_reason_code: r.reasonCode,
        p_http_code: r.httpCode,
        p_latency_ms: r.latencyMs,
        p_attempt_count: r.attemptCount,
        p_maintenance: false,
      });
      if (ok === true) recorded += 1;
    }

    await rpc('finish_run', {
      p_check_date: lease.check_date,
      p_lease_token: lease.lease_token,
      p_state: 'completed',
      p_summary_code: recorded === results.length ? 'ok' : 'partial',
    });
  } catch {
    await rpc('finish_run', {
      p_check_date: lease.check_date,
      p_lease_token: lease.lease_token,
      p_state: 'failed',
      p_summary_code: 'run_error',
    }).catch(() => {});
    return json(503, { success: false, error: 'Daily monitoring run failed', code: 'RUN_FAILED' });
  }

  const prune = await rpc('prune_expired', {
    p_now: new Date().toISOString(),
    p_keep_days: 90,
  }).catch(() => ({ skipped: true }));

  const allowLoopbackMail = env.get('WP_DAILY_ALLOW_LOOPBACK_MAIL') === 'true';
  const emailSummary =
    env.get('WP_DAILY_ALERTS_ENABLED') === 'true'
      ? await drainOperatorAlerts({
          resendApiKey: env.get('RESEND_API_KEY') ?? '',
          resendOrigin: env.get('WP_DAILY_RESEND_ORIGIN') ?? 'https://api.resend.com',
          allowLoopback: allowLoopbackMail,
          supabaseUrl,
          monitorToken,
          callRpc: (_url, _tok, name, args) => rpc(name, args),
        })
      : { disabled: true };

  return json(200, {
    success: true,
    data: { checkDate: lease.check_date, checked: results.length, recorded, prune, email: emailSummary },
  });
}

// Register Deno HTTP handler only when executed inside Supabase Edge Functions.
const denoRuntime = (globalThis as unknown as { Deno?: { serve?: (fn: (req: Request) => Promise<Response>) => void } }).Deno;
if (typeof denoRuntime?.serve === 'function') {
  denoRuntime.serve((req) => handleDailyMonitorRequest(req, denoEnv));
}
