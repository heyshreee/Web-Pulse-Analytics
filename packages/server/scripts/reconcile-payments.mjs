import gateway from '../src/config/razorpay.js';
import db from '../src/config/supabase.js';
import { reconcile } from '../src/services/reconciliation.js';

const to = Math.floor(Date.now() / 1000);
try {
    const report = await reconcile(gateway, db, Number(process.argv[2] ?? to - 86400), Number(process.argv[3] ?? to));
    console.log(JSON.stringify(report));
    if (report.issues.length) process.exitCode = 2;
} catch {
    console.error('Payment reconciliation incomplete. Check service configuration and the requested time window.');
    process.exitCode = 1;
}
