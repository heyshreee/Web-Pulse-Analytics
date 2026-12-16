import supabase from '../config/supabase.js';
import usageService from '../services/usage.service.js';
import TelegramService, { isTelegramBotToken } from '../services/telegram.service.js';
import { PLAN_ORDER, normalizePlanId } from '../config/plans.js';
import asyncHandler from '../utils/asyncHandler.js';
import AppError from '../errors/AppError.js';

// Integration credentials stay server-side. Never return stored bot tokens to
// the browser, even to the user who supplied them.
const sanitizeLinkedAccounts = (accounts = {}) => {
    const safe = {};
    for (const [platform, value] of Object.entries(accounts || {})) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
        const { bot_token: _botToken, ...publicFields } = value;
        safe[platform] = publicFields;
    }
    return safe;
};

export const getLinkedAccounts = asyncHandler(async (req, res) => {
    const { data, error } = await supabase
        .from('users')
        .select('linked_accounts')
        .eq('id', req.user.id)
        .single();

    if (error) throw error;
    res.json(sanitizeLinkedAccounts(data.linked_accounts));
});

export const linkTelegram = asyncHandler(async (req, res) => {
    const { chat_id, username, bot_token } = req.body;

    if (!chat_id) {
        throw AppError.badRequest('Chat ID is required');
    }

    if (bot_token != null && bot_token !== '' && !isTelegramBotToken(bot_token)) {
        throw AppError.badRequest('Invalid Telegram bot token');
    }

    // Check Plan - Telegram is Pro and above
    const usage = await usageService.calculateUsage(req.user.id);
    const normalizedPlan = normalizePlanId(usage.plan || req.user?.plan || 'nano');
    const currentRank = PLAN_ORDER.indexOf(normalizedPlan);
    const proRank = PLAN_ORDER.indexOf('pro');

    if (currentRank < proRank) {
        return res.status(403).json({
            error: 'Telegram integration is available on Pro plan and above.',
            required_plan: 'pro'
        });
    }

    // Fetch existing
    const { data: user } = await supabase
        .from('users')
        .select('linked_accounts')
        .eq('id', req.user.id)
        .single();

    const existing = user?.linked_accounts || {};

    const newData = {
        ...existing,
        telegram: {
            chat_id,
            username,
            bot_token: bot_token || null, // Store custom token if provided
            linked_at: new Date().toISOString()
        }
    };

    const { error } = await supabase
        .from('users')
        .update({ linked_accounts: newData })
        .eq('id', req.user.id);

    if (error) throw error;

    // A delivery failure must not roll back a link that was already saved.
    await TelegramService.send(
        chat_id,
        'Welcome to WebPulse Analytics! Your Telegram account has been successfully linked.',
        bot_token
    ).catch((error) => {
        console.error('[linked-accounts] Telegram welcome message failed:', error.message);
    });

    res.json({ success: true, linked_accounts: sanitizeLinkedAccounts(newData) });
});

export const unlinkAccount = asyncHandler(async (req, res) => {
    const { platform } = req.params; // telegram

    if (!['telegram'].includes(platform)) {
        throw AppError.badRequest('Invalid platform');
    }

    const { data: user } = await supabase
        .from('users')
        .select('linked_accounts')
        .eq('id', req.user.id)
        .single();

    const existing = user?.linked_accounts || {};

    if (existing[platform]) {
        delete existing[platform];

        const { error } = await supabase
            .from('users')
            .update({ linked_accounts: existing })
            .eq('id', req.user.id);

        if (error) throw error;
    }

    res.json({ success: true, linked_accounts: sanitizeLinkedAccounts(existing) });
});

export default { getLinkedAccounts, linkTelegram, unlinkAccount };
