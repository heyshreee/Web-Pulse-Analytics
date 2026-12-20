import { profileColumns, publicProfile } from '../utils/publicUser.js';
import supabase from '../config/supabase.js';
import { env } from '../config/env.js';
import bcrypt from 'bcryptjs';
import usageService from '../services/usage.service.js';
import ActivityLogService from '../services/activity.service.js';
import sessionService from '../services/session.service.js';
import EmailService from '../services/email.service.js';
import asyncHandler from '../utils/asyncHandler.js';
import AppError from '../errors/AppError.js';
import { validatePassword } from '../utils/validators.js';

let cloudinaryPromise = null;
const getCloudinary = () => {
    if (!cloudinaryPromise) {
        cloudinaryPromise = import('cloudinary')
            .then((cloudinaryPkg) => {
                const cloudinary = cloudinaryPkg.v2 || cloudinaryPkg.default?.v2;
                cloudinary.config({
                    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
                    api_key: process.env.CLOUDINARY_API_KEY,
                    api_secret: process.env.CLOUDINARY_API_SECRET
                });
                return cloudinary;
            })
            .catch((err) => {
                cloudinaryPromise = null;
                throw err;
            });
    }
    return cloudinaryPromise;
};

export const getUsageStats = asyncHandler(async (req, res) => {
    const userId = req.user.id;
    const usage = await usageService.calculateUsage(userId);
    if (!env.cloudMode && req.query.instance === '1') {
        // Check the local operator role on every request, never from client claims.
        const { data, error } = await supabase.from('users').select('role').eq('id', userId).single();
        if (error && error.code !== '42703') throw new AppError(503, 'Instance status unavailable');
        if (!error && data?.role === 'admin') {
            const [accounts, projects] = await Promise.all(['users', 'projects'].map(table =>
                supabase.from(table).select('id', { count: 'exact', head: true })
            ));
            if (accounts.error || projects.error) throw new AppError(503, 'Instance counts unavailable');
            usage.instance = { accounts: accounts.count, projects: projects.count };
        }
        res.set('Cache-Control', 'private, no-store');
    }
    res.json(usage);
});

export const updateProfile = asyncHandler(async (req, res) => {
    const userId = req.user.id;
    const { name, bio, timezone, language, job_title } = req.body;

    const updates = {};
    if (name !== undefined) updates.name = name;
    if (bio !== undefined) updates.bio = bio;
    if (timezone !== undefined) updates.timezone = timezone;
    if (language !== undefined) updates.language = language;
    if (job_title !== undefined) updates.job_title = job_title;

    const { data, error } = await supabase
        .from('users')
        .update(updates)
        .eq('id', userId)
        .select(profileColumns)
        .single();

    if (error) throw error;

    await ActivityLogService.log(
        null,
        userId,
        'user.profile_update',
        'Updated profile details',
        'success',
        req.ip
    );

    res.json({ success: true, user: publicProfile(data) });
});

export const updateAvatar = asyncHandler(async (req, res) => {
    const userId = req.user.id;
    const file = req.file;

    if (!file) {
        throw AppError.badRequest('No file uploaded');
    }

    // Upload to Cloudinary
    const cloudinary = await getCloudinary();
    const b64 = Buffer.from(file.buffer).toString('base64');
    let dataURI = "data:" + file.mimetype + ";base64," + b64;

    const result = await cloudinary.uploader.upload(dataURI, {
        folder: 'obs-tracker/avatars',
        public_id: `user_${userId}`,
        overwrite: true,
        transformation: [{ width: 400, height: 400, crop: 'fill' }]
    });

    // Update Supabase
    const { error } = await supabase
        .from('users')
        .update({ avatar_url: result.secure_url })
        .eq('id', userId)
        .select('avatar_url')
        .single();

    if (error) throw error;

    await ActivityLogService.log(
        null,
        userId,
        'user.avatar_update',
        'Updated profile picture',
        'success',
        req.ip
    );

    res.json({ success: true, avatar_url: result.secure_url });
});

export const updatePassword = asyncHandler(async (req, res) => {
    const userId = req.user.id;
    const { currentPassword, newPassword } = req.body || {};

    if (typeof newPassword !== 'string' || !validatePassword(newPassword)) {
        throw AppError.badRequest('New password must be at least 6 characters');
    }

    // Verify current password when a local password is already set
    const { data: user, error: lookupError } = await supabase
        .from('users')
        .select('password_hash, email, name, updated_at')
        .eq('id', userId)
        .single();

    if (lookupError) throw lookupError;
    if (!user) throw AppError.notFound('User not found');

    const hasExistingPassword = Boolean(user.password_hash && user.password_hash !== 'google_auth');
    if (!hasExistingPassword) {
        throw AppError.badRequest('Use Forgot password to set your first password by email.');
    }
    if (typeof currentPassword !== 'string' || !currentPassword) {
        throw AppError.badRequest('Current password is required');
    }
    const isMatch = await bcrypt.compare(currentPassword, user.password_hash);
    if (!isMatch) {
        throw AppError.badRequest('Incorrect current password');
    }

    // Hash new password
    const passwordHash = await bcrypt.hash(newPassword, 10);

    const { error } = await supabase
        .from('users')
        .update({ password_hash: passwordHash })
        .eq('id', userId)
        // Keep the password hash out of PostgREST query strings and access logs.
        .eq('updated_at', user.updated_at)
        .select('id')
        .single();

    if (error) throw error;
    await sessionService.revokeAllSessions(userId, { strict: true });
    const changedAt = new Date();
    await EmailService.sendPasswordChangedEmail(user.email, changedAt.toLocaleDateString(),
        changedAt.toLocaleTimeString(), user.name);

    await ActivityLogService.log(
        null,
        userId,
        'user.password_change',
        'Changed password',
        'warning',
        req.ip
    );

    res.json({ success: true, message: 'Password updated successfully' });
});

export const getSessions = asyncHandler(async (req, res) => {
    const rows = await sessionService.listSessions(req.user.id);

    const sessions = rows.map((row) => ({
        id: row.id,
        device: row.user_agent || 'Unknown device',
        ip: row.ip || null,
        lastActive: row.last_seen_at || row.created_at,
        isCurrent: Boolean(req.tokenId) && row.token_id === req.tokenId,
        location: 'Unknown'
    }));

    res.json(sessions);
});

export const revokeSession = asyncHandler(async (req, res) => {
    const { sessionId } = req.params;

    // Ownership is part of the update filter, so one account can never
    // revoke another account's session.
    const revoked = await sessionService.revokeSession(req.user.id, sessionId);

    if (!revoked) {
        throw AppError.notFound('Session not found');
    }

    res.json({ success: true, message: 'Session revoked' });
});

export const updateNotificationPreferences = asyncHandler(async (req, res) => {
    const userId = req.user.id;
    const { preferences } = req.body;

    const { data, error } = await supabase
        .from('users')
        .update({ notification_preferences: preferences })
        .eq('id', userId)
        .select('notification_preferences')
        .single();

    if (error) throw error;

    res.json({ success: true, preferences: data.notification_preferences });
});

export default { getUsageStats, updateProfile, updateAvatar, updatePassword, getSessions, revokeSession, updateNotificationPreferences };
