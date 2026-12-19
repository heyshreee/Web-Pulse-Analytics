import { verifyToken, TOKEN_PURPOSE } from '../utils/jwt.js';
import { isSessionActive } from '../services/session.service.js';
import supabase from '../config/supabase.js';
import { hasActiveMembership } from '../utils/projectAuth.js';
import { memberRoom } from './projectRooms.js';
import cookie from 'cookie';

/**
 * Extracts and validates the session token from cookies, handshake auth, or headers.
 * Returns the decoded token when valid and active, or null.
 */
export const authenticateSocket = async (socket) => {
    try {
        const cookies = cookie.parse(socket.request?.headers?.cookie || '');
        const token =
            cookies.token ||
            socket.handshake?.auth?.token ||
            socket.handshake?.headers?.authorization?.replace(/^Bearer\s+/i, '');

        if (!token) return null;

        const decoded = verifyToken(token);
        if (decoded.purpose !== TOKEN_PURPOSE.SESSION) {
            return null;
        }

        // Validate server-side session revocation
        const active = await isSessionActive(decoded.jti);
        if (active !== true) {
            return null;
        }

        return decoded;
    } catch {
        return null;
    }
};

async function authorizedRoom(projectId, userId) {
    const { data: project, error } = await supabase.from('projects')
        .select('id, user_id, owner_id').eq('id', projectId).maybeSingle();
    if (error || !project) return null;
    if (project.user_id === userId || project.owner_id === userId) return `project_${project.id}`;
    const { data: membership, error: denied } = await supabase.from('project_members')
        .select('id, role, status').eq('project_id', projectId).eq('user_id', userId).maybeSingle();
    return !denied && membership?.id && hasActiveMembership(membership)
        ? memberRoom(project.id, membership.id) : null;
}

export default (io) => {
    io.use(async (socket, next) => {
        const user = await authenticateSocket(socket);
        if (!user) {
            return next(new Error('Authentication error'));
        }
        socket.user = user;
        next();
    });

    io.on('connection', (socket) => {
        console.log(`User ${socket.user.id} connected via socket`);

        // Auto-join user room for account-level updates (usage, notifications)
        socket.join(`user_${socket.user.id}`);
        console.log(`User ${socket.user.id} joined room user_${socket.user.id}`);

        // Leaving or disconnecting invalidates outstanding authorization reads.
        const pending = new Map();
        const subscriptions = new Map();
        function leave(projectId) {
            pending.delete(projectId);
            const room = subscriptions.get(projectId);
            subscriptions.delete(projectId);
            if (room) socket.leave(room);
        }

        const revalidateInterval = setInterval(async () => {
            const user = await authenticateSocket(socket);
            if (!user) {
                console.log(`Socket session revoked for user ${socket.user.id}, disconnecting...`);
                socket.emit('error', { message: 'Session expired' });
                socket.disconnect();
                return;
            }
            for (const [id, room] of subscriptions) {
                try {
                    if (await authorizedRoom(id, user.id) === room) continue;
                } catch {
                    // Rejoin requires a fresh successful permission check.
                }
                if (subscriptions.get(id) === room) leave(id);
            }
        }, 5 * 60 * 1000);
        revalidateInterval.unref?.();

        socket.on('join_project', async (projectId, callback) => {
            const reply = result => { if (typeof callback === 'function') callback(result); };
            if (typeof projectId !== 'string' || !projectId) return reply({ error: 'MISSING_PROJECT_ID' });
            const id = projectId.toLowerCase();
            const request = Symbol();
            pending.set(id, request);
            try {
                const room = await authorizedRoom(id, socket.user.id);
                if (pending.get(id) !== request) return reply({ error: 'CANCELLED' });
                if (!room) {
                    leave(id);
                    return reply({ error: 'UNAUTHORIZED' });
                }
                const old = subscriptions.get(id);
                if (old && old !== room) socket.leave(old);
                subscriptions.set(id, room);
                await socket.join(room);
                const confirmed = await authorizedRoom(id, socket.user.id);
                if (pending.get(id) !== request) {
                    if (subscriptions.get(id) !== room) socket.leave(room);
                    return reply({ error: 'CANCELLED' });
                }
                if (confirmed !== room) {
                    leave(id);
                    return reply({ error: 'UNAUTHORIZED' });
                }
                reply({ success: true });
            } catch {
                if (pending.get(id) === request) leave(id);
                reply({ error: 'SERVER_ERROR' });
            } finally {
                if (pending.get(id) === request) pending.delete(id);
            }
        });

        socket.on('leave_project', projectId => {
            if (typeof projectId === 'string') leave(projectId.toLowerCase());
        });

        socket.on('disconnect', () => {
            pending.clear();
            subscriptions.clear();
            clearInterval(revalidateInterval);
            console.log('Client disconnected');
        });
    });
};
