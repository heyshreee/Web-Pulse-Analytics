import { accountColumns } from '../utils/publicUser.js';
import { createHmac, randomInt } from 'node:crypto';
import env from '../config/env.js';
import AppError from '../errors/AppError.js';

function digest(email, code) {
    return createHmac('sha256', env.jwtSecret)
        .update(JSON.stringify(['email-verification', email, code])).digest('hex');
}

export function createCode(email) {
    const code = String(randomInt(100000, 1000000));
    return { code, fields: {
        otp_code: digest(email, code),
        otp_expires_at: new Date(Date.now() + 600000).toISOString()
    } };
}

export async function consumeCode(db, email, code) {
    const { data, error } = await db.from('users')
        .update({ is_verified: true, otp_code: null, otp_expires_at: null })
        .eq('email', email).eq('is_verified', false)
        .eq('otp_code', digest(email, code))
        .gt('otp_expires_at', new Date().toISOString())
        .select(accountColumns).maybeSingle();
    if (error) throw error;
    if (!data) throw AppError.badRequest('Invalid or expired verification code');
    return data;
}
