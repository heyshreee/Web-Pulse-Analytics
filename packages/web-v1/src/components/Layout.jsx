import { useState, useEffect, useEffectEvent, useRef } from 'react';
import { documentationUrl } from '@webpulse/utilities';
import { useDeployment, canManageBilling } from '../context/deployment';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import {
    LayoutDashboard,
    BookOpen,
    Folder,
    CreditCard,
    User,
    LogOut,
    Menu,
    X,
    Loader2,
    Activity,
    BarChart2,
    Key,
    Zap
} from 'lucide-react';
import { apiRequest, getSocketUrl, isSocketEnabled } from '../utils/api';
import {
    clearSession,
    setSession,
    isAuthenticated,
    markLoggedOut,
    wasJustLoggedOut,
    setLoggingOut,
    SESSION_FLAG
} from '../utils/auth';
import { io } from 'socket.io-client';
import Notifications from './Notifications';
import ThemeToggle from './ThemeToggle';
import Logo from './Logo';
import PageTransition from './PageTransition';
import StudioFooter from './StudioFooter';

export default function Layout({ startup }) {
    const [initialDashboard, setInitialDashboard] = useState(null);
    const sidebarSeeded = useRef(false);
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [isLoggingOut, setIsLoggingOut] = useState(false);
    const [sidebarLoading, setSidebarLoading] = useState(true);
    const [isPageLoading, setIsPageLoading] = useState(true);
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [pinnedProjects, setPinnedProjects] = useState([]);
    const [usageStats, setUsageStats] = useState({});
    const location = useLocation();
    const navigate = useNavigate();

    const [socket, setSocket] = useState(null);
    const [connected, setConnected] = useState(false);
    const socketRef = useRef(null);
    const loggingOutRef = useRef(false);

    // Route changes should not re-fetch the session or reconnect the socket.
    const started = useRef(false);
    const loadInitialUser = useEffectEvent(() => {
        if (started.current) return;
        started.current = true;
        loadUser(true);
    });
    const refreshSidebar = useEffectEvent(initial => loadSidebarData(initial));
    const userId = user?.id;
    const refreshMs = Math.max(30000, (Number(usageStats?.limits?.dashboard_refresh_seconds) || 60) * 1000);

    useEffect(() => {
        loadInitialUser();
        const timer = setTimeout(() => {
            setIsPageLoading(false);
        }, 1200);
        return () => clearTimeout(timer);
    }, []);

    useEffect(() => {
        const handleStorage = (e) => {
            if ((e.key === SESSION_FLAG && e.newValue !== '1') || e.key === null) {
                if (socketRef.current) {
                    try {
                        socketRef.current.disconnect();
                    } catch {
                        // ignore
                    }
                    socketRef.current = null;
                }
                if (typeof window !== 'undefined' && window.socket) {
                    window.socket = undefined;
                }
                setUser(null);
                navigate('/login', { replace: true, state: { loggedOut: true } });
            }
        };
        const handlePageShow = (e) => {
            if (e.persisted && !isAuthenticated()) {
                clearSession();
                setUser(null);
                navigate('/login', { replace: true, state: { loggedOut: true } });
            }
        };
        window.addEventListener('storage', handleStorage);
        window.addEventListener('pageshow', handlePageShow);
        return () => {
            window.removeEventListener('storage', handleStorage);
            window.removeEventListener('pageshow', handlePageShow);
        };
    }, [navigate]);

    useEffect(() => {
        if (!userId || isLoggingOut) return;

        if (!sidebarSeeded.current) refreshSidebar(true);

        if (isSocketEnabled()) {
            const newSocket = io(getSocketUrl(), {
                withCredentials: true,
                transports: ['websocket'],
                reconnectionDelayMax: 10000,
                reconnectionDelay: 2000,
                timeout: 10000,
            });

            socketRef.current = newSocket;
            window.socket = newSocket;
            setSocket(newSocket);

            newSocket.on('connect', () => {
                setConnected(true);
                newSocket.emit('join', `user_${userId}`);
            });
            newSocket.on('disconnect', () => setConnected(false));

            newSocket.on('connect_error', (err) => {
                if (import.meta.env.DEV) {
                    console.debug('Socket.IO connection notice:', err.message);
                }
            });

            newSocket.on('usage_update', (data) => {
                setUsageStats(prev => ({ ...prev, ...data }));
            });

            newSocket.on('new_notification', (data) => {
                window.dispatchEvent(new CustomEvent('notification_received', { detail: data }));
            });
        }

        return () => {
            if (socketRef.current) {
                const s = socketRef.current;
                socketRef.current = null;
                if (s.connected) {
                    s.disconnect();
                } else {
                    s.once('connect', () => s.disconnect());
                    s.once('connect_error', () => s.disconnect());
                }
            }
        };
    }, [userId, isLoggingOut]);

    useEffect(() => {
        if (!userId || isLoggingOut) return;
        const interval = setInterval(() => {
            if (!document.hidden) refreshSidebar(false);
        }, refreshMs);
        return () => clearInterval(interval);
    }, [userId, isLoggingOut, refreshMs]);

    const loadUser = async (initial = false) => {
        try {
            const dashboard = /^\/dashboard\/?$/.test(location.pathname);
            const pending = initial && dashboard && startup?.current;
            const result = pending ? await pending : null;
            const first = result && startup.current === pending ? result : null;
            if (startup) startup.current = null;
            if (loggingOutRef.current) return;
            const userData = first?.user?.id ? first.user : await apiRequest('/auth/me');
            if (first?.user?.id && ['realtime', '24h', '7d', '30d'].every(key => first.ranges?.[key]?.range === key)) {
                setInitialDashboard({ ...first, userId: userData.id });
                if (first.usage && Array.isArray(first.projects)) {
                    setPinnedProjects(first.projects.filter(p => p.is_pinned));
                    setUsageStats(first.usage);
                    sidebarSeeded.current = true;
                    setSidebarLoading(false);
                }
            }
            if (!userData || !userData.id) {
                clearSession();
                setUser(null);
                navigate('/login', { replace: true });
                return;
            }
            setSession();
            setUser(userData);
            setLoading(false);
        } catch (err) {
            if (err?.status !== 503) {
                clearSession();
            }
            setUser(null);
            if (wasJustLoggedOut()) {
                navigate('/login', { replace: true, state: { loggedOut: true } });
            } else {
                const returnUrl = encodeURIComponent(location.pathname + location.search);
                navigate(`/login?returnUrl=${returnUrl}`, { replace: true });
            }
        }
    };

    const loadSidebarData = async (initial = false) => {
        if (loggingOutRef.current) return;
        try {
            const [projects, usage] = await Promise.all([
                apiRequest('/projects'),
                apiRequest('/usage')
            ]);

            setPinnedProjects(projects.filter(p => p.is_pinned));
            setUsageStats(usage);

            // Sync user plan only when normalized plan actually changed
            const currentNorm = user?.normalized_plan || user?.plan;
            if (usage.plan && currentNorm && usage.plan !== currentNorm) {
                setUser(prev => (prev ? { ...prev, plan: usage.plan, normalized_plan: usage.plan } : prev));
            }
        } catch (error) {
            console.error('Failed to load sidebar data', error);
        } finally {
            if (initial) {
                setSidebarLoading(false);
            }
        }
    };

    const handleLogout = async () => {
        if (loggingOutRef.current) return;
        loggingOutRef.current = true;
        setIsLoggingOut(true);
        setLoggingOut(true);

        if (socketRef.current) {
            try {
                socketRef.current.disconnect();
            } catch {
                // ignore
            }
            socketRef.current = null;
        }
        if (typeof window !== 'undefined' && window.socket) {
            window.socket = undefined;
        }

        clearSession();

        // Await server-side session revocation + cookie clearing before
        // navigating to /login so /auth/me cannot race and restore the session.
        try {
            const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
            try {
                await apiRequest('/auth/logout', {
                    method: 'POST',
                    ...(controller ? { signal: controller.signal } : {})
                });
            } finally {
                if (timer) clearTimeout(timer);
            }
        } catch {
            // Proceed with local sign-out even if server call fails or session already expired.
        } finally {
            setUser(null);
            markLoggedOut();
            setLoggingOut(false);
            navigate('/login', { replace: true, state: { loggedOut: true } });
        }
    };

    const deployment = useDeployment();
    const { cloud } = deployment;
    const navItems = [
        { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { path: '/dashboard/projects', label: 'Projects', icon: Folder },
        ...(cloud && user?.entitlements?.features?.status_pages === true && user.entitlements.access?.v1 === true
            ? [{ path: '/dashboard/status', label: 'Status pages', icon: Activity }] : []),
        { path: '/dashboard/activity', label: 'Activity Log', icon: Activity },
        { path: '/dashboard/api-key', label: 'API Keys', icon: Key },
        ...(cloud ? [{ path: '/dashboard/billing', label: 'Billing', icon: CreditCard }] : []),
        ...(canManageBilling(deployment,user) ? [{ path: '/dashboard/admin', label: 'Administration', icon: Key }] : []),
    ];

    const formatUsagePercent = (used, limit) => {
        if (!Number.isFinite(used) || !limit) return '—';
        const pct = (used / limit) * 100;
        if (pct > 0 && pct < 0.1) return '<0.1%';
        return `${Math.round(pct)}%`;
    };

    const formatCompactLimit = (limit) => {
        if (!limit) return '0';
        if (limit >= 1000000) return `${(limit / 1000000).toFixed(0)}M`;
        if (limit >= 1000) return `${(limit / 1000).toFixed(0)}k`;
        return limit.toLocaleString();
    };

    const isSettingsPage = location.pathname.startsWith('/dashboard/settings');

    if (loading || isLoggingOut || !user) {
        return (
            <div className={`wp-shell font-sans text-[var(--wp-text-primary)] ${isSettingsPage ? 'wp-shell-full' : ''}`}>
                {/* Top Studio Bar Skeleton */}
                <header className="col-span-full h-[46px] border-b border-[var(--wp-border-default)] bg-[var(--wp-bg-canvas)] px-3 sm:px-4 flex items-center justify-between z-30 animate-pulse">
                    <div className="flex items-center gap-2">
                        <div className="w-[22px] h-[22px] rounded bg-[var(--wp-border-default)]" />
                        <div className="h-4 w-20 bg-[var(--wp-border-default)] rounded" />
                        <span className="text-[var(--wp-border-strong)] mx-1 text-xs select-none">/</span>
                        <div className="h-4 w-32 bg-[var(--wp-border-subtle)] rounded hidden sm:block" />
                    </div>
                    <div className="flex items-center gap-2">
                        <div className="h-7 w-16 bg-[var(--wp-border-subtle)] rounded hidden sm:block" />
                        <div className="h-7 w-7 bg-[var(--wp-border-subtle)] rounded" />
                        <div className="h-5 w-14 bg-[var(--wp-border-subtle)] rounded hidden sm:block" />
                        <div className="h-7 w-7 bg-[var(--wp-border-subtle)] rounded-full" />
                    </div>
                </header>

                {/* Left Control Rail Skeleton */}
                {!isSettingsPage && (
                    <aside className="w-[224px] min-w-[224px] max-w-[224px] border-r border-[var(--wp-border-default)] bg-[var(--wp-bg-canvas)] flex flex-col justify-between p-2.5 hidden lg:flex animate-pulse">
                        <div className="space-y-4">
                            <div>
                                <div className="h-3 w-14 bg-[var(--wp-border-subtle)] rounded mb-2 px-1" />
                                <div className="space-y-1">
                                    {[1, 2, 3, 4, 5].map((i) => (
                                        <div key={i} className="h-[30px] rounded-md px-2 flex items-center gap-2 bg-[var(--wp-bg-subtle)]/60">
                                            <div className="h-3.5 w-3.5 rounded bg-[var(--wp-border-default)]" />
                                            <div className={`h-3 rounded bg-[var(--wp-border-default)] ${i === 1 ? 'w-20' : i === 2 ? 'w-16' : i === 3 ? 'w-24' : 'w-14'}`} />
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <div className="h-3 w-20 bg-[var(--wp-border-subtle)] rounded mb-2 px-1" />
                                <div className="h-[28px] rounded-md bg-[var(--wp-bg-subtle)]/40" />
                            </div>
                        </div>

                        <div className="border border-[var(--wp-border-default)] rounded-md p-2.5 space-y-2 bg-[var(--wp-bg-surface)]">
                            <div className="h-3 w-20 bg-[var(--wp-border-subtle)] rounded" />
                            <div className="h-1 w-full bg-[var(--wp-border-default)] rounded-full" />
                            <div className="h-6 w-full bg-[var(--wp-border-subtle)] rounded" />
                        </div>
                    </aside>
                )}

                {/* Main Viewport Skeleton */}
                <div className={`flex flex-col min-w-0 h-full overflow-hidden bg-[var(--wp-bg-canvas)] ${isSettingsPage ? 'col-span-full' : ''}`}>
                    <main className="flex-1 p-3 sm:p-4 space-y-3 animate-pulse">
                        <div className="flex justify-between items-center h-8">
                            <div className="h-4 w-32 bg-[var(--wp-border-default)] rounded" />
                            <div className="h-7 w-28 bg-[var(--wp-border-default)] rounded" />
                        </div>
                        <div className="wp-panel h-[82px] bg-[var(--wp-bg-surface)]" />
                        <div className="grid grid-cols-12 gap-3 h-[420px]">
                            <div className="col-span-7 wp-panel bg-[var(--wp-bg-surface)]" />
                            <div className="col-span-5 wp-panel bg-[var(--wp-bg-surface)]" />
                        </div>
                    </main>
                    <footer className="h-[28px] border-t border-[var(--wp-border-subtle)] px-4 flex items-center justify-between text-[11px] font-mono text-[var(--wp-text-muted)] bg-[var(--wp-bg-canvas)]">
                        <div className="h-2.5 w-48 bg-[var(--wp-border-subtle)] rounded" />
                        <div className="h-2.5 w-24 bg-[var(--wp-border-subtle)] rounded" />
                    </footer>
                </div>
            </div>
        );
    }

    const usagePercentage = usageStats.monthlyLimit ? Math.min(((usageStats.totalViews ?? 0) / usageStats.monthlyLimit) * 100, 100) : 0;
    const storagePct = usageStats.storageLimit ? Math.min(((usageStats.storageUsed ?? 0) / usageStats.storageLimit) * 100, 100) : 0;

    const formatBytes = (bytes) => {
        if (!bytes || bytes === 0) return '0.0 MB';
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
        return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
    };

    const isSidebarBusy = sidebarLoading || isPageLoading;

    return (
        <div className={`wp-shell font-sans text-[var(--wp-text-primary)] ${isSettingsPage ? 'wp-shell-full' : ''}`}>
            {/* Mobile Sidebar Overlay */}
            {sidebarOpen && !isSettingsPage && (
                <div
                    className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 lg:hidden animate-fade-in"
                    onClick={() => setSidebarOpen(false)}
                />
            )}

            {/* Top Studio Bar (46px) */}
            <header className="col-span-full h-[46px] border-b border-[var(--wp-border-default)] bg-[var(--wp-bg-canvas)] px-3 sm:px-4 flex items-center justify-between z-30 select-none">
                <div className="flex items-center gap-2">
                    {!isSettingsPage && (
                        <button
                            className="lg:hidden p-1.5 -ml-1 text-[var(--wp-text-secondary)] hover:text-[var(--wp-text-primary)] hover:bg-[var(--wp-bg-hover)] rounded-md transition-colors"
                            onClick={() => setSidebarOpen(true)}
                            aria-label="Open navigation menu"
                        >
                            <Menu className="h-4 w-4" />
                        </button>
                    )}
                    <Link to="/dashboard" className="flex items-center gap-2 group">
                        <img src="/pulse.svg" alt="" width="24" height="24" className="rounded-md ring-1 ring-white/20" />
                        <span className="text-[13px] font-semibold tracking-tight text-[var(--wp-text-primary)]">
                            WebPulse
                        </span>
                    </Link>
                    <span className="text-[var(--wp-border-strong)] mx-1 text-xs select-none">/</span>
                    <span className="wp-metric-mono text-[10.5px] text-[var(--wp-text-muted)] hidden sm:inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-[var(--wp-bg-subtle)] border border-[var(--wp-border-subtle)]">
                        Powered by Edge Telemetry
                    </span>
                </div>

                <div className="flex items-center gap-2">
                    <ThemeToggle />

                    <Notifications />

                    {user && (
                        <div className="flex items-center gap-2 pl-1 border-l border-[var(--wp-border-subtle)] ml-1">
                            {cloud && <Link
                                to="/dashboard/billing"
                                className="wp-metric-mono text-[10px] uppercase font-semibold px-2 py-0.5 rounded border border-[var(--wp-border-default)] bg-[var(--wp-bg-surface)] text-[var(--wp-text-secondary)] hover:text-[var(--wp-text-primary)] hover:border-[var(--wp-border-strong)] transition-all inline-flex items-center gap-1.5 select-none"
                                title="Subscription plan — click to manage in Billing"
                            >
                                <span className={`h-1.5 w-1.5 rounded-full ${
                                    ['pro', 'business', 'enterprise'].includes((user.plan || usageStats?.plan || '').toLowerCase())
                                        ? 'bg-emerald-500'
                                        : 'bg-[var(--wp-text-muted)]'
                                }`} />
                                <span>{(user.plan || usageStats?.plan || 'Free').toUpperCase()}</span>
                            </Link>}

                            <div className="relative group">
                                <button className="h-7 w-7 rounded-full border border-[var(--wp-border-default)] bg-[var(--wp-bg-subtle)] flex items-center justify-center text-[var(--wp-text-primary)] overflow-hidden hover:border-[var(--wp-border-strong)] transition-all">
                                    {user.avatar_url ? (
                                        <img src={user.avatar_url} alt={user.name} className="h-full w-full object-cover" />
                                    ) : (
                                        <span className="text-[11px] font-medium font-mono uppercase">
                                            {(user.name || user.email || 'U').charAt(0)}
                                        </span>
                                    )}
                                </button>
                                {/* Dropdown Menu */}
                                <div className="absolute right-0 mt-2 w-48 bg-[var(--wp-bg-surface)] border border-[var(--wp-border-default)] rounded-md py-1 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all origin-top-right z-50">
                                    <div className="px-3 py-1.5 border-b border-[var(--wp-border-subtle)]">
                                        <p className="text-xs font-medium text-[var(--wp-text-primary)] truncate">{user.email}</p>
                                        {cloud && <p className="text-[10.5px] text-[var(--wp-text-muted)] font-mono flex items-center gap-1 mt-0.5">
                                            <span className="wp-live-dot" />
                                            {user.plan ? user.plan.toUpperCase() : 'FREE'} PLAN
                                        </p>}
                                    </div>
                                    <Link to="/dashboard/settings" className="block px-3 py-1.5 text-xs text-[var(--wp-text-secondary)] hover:text-[var(--wp-text-primary)] hover:bg-[var(--wp-bg-hover)]">Profile Settings</Link>
                                    {cloud && <Link to="/dashboard/billing" className="block px-3 py-1.5 text-xs text-[var(--wp-text-secondary)] hover:text-[var(--wp-text-primary)] hover:bg-[var(--wp-bg-hover)]">Billing</Link>}
                                    <div className="my-1 border-t border-[var(--wp-border-subtle)]" />
                                    <button
                                        onClick={handleLogout}
                                        className="w-full text-left px-3 py-1.5 text-xs text-red-500 hover:bg-red-500/10"
                                    >
                                        Sign out
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </header>

            {/* Left Control Rail (224px) */}
            {!isSettingsPage && (
                <aside className={`
                    fixed lg:static top-[46px] bottom-0 left-0 z-40 w-[224px] min-w-[224px] max-w-[224px] bg-[var(--wp-bg-canvas)] border-r border-[var(--wp-border-default)] transform transition-transform duration-200 ease-in-out flex flex-col justify-between p-2.5 lg:h-full min-h-0 overflow-hidden
                    ${sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
                `}>
                    <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
                        <div>
                            <div className="wp-label-section px-2 mb-1.5 uppercase">Workspace</div>
                            {isSidebarBusy ? (
                                <div className="space-y-1 animate-pulse" aria-label="Loading navigation">
                                    {[
                                        { path: '/dashboard', labelWidth: 'w-20', isRoute: location.pathname === '/dashboard' },
                                        { path: '/dashboard/projects', labelWidth: 'w-16', isRoute: location.pathname.startsWith('/dashboard/projects') },
                                        { path: '/dashboard/activity', labelWidth: 'w-24', isRoute: location.pathname === '/dashboard/activity' },
                                        { path: '/dashboard/api-key', labelWidth: 'w-16', isRoute: location.pathname === '/dashboard/api-key' },
                                        ...(cloud ? [{ path: '/dashboard/billing', labelWidth: 'w-14', isRoute: location.pathname === '/dashboard/billing' }] : []),
                                    ].map((item, idx) => (
                                        <div
                                            key={idx}
                                            className={`h-[30px] rounded-md px-2 flex items-center gap-2 ${
                                                item.isRoute ? 'bg-[var(--wp-bg-active)]' : 'bg-transparent'
                                            }`}
                                        >
                                            <div className="h-3.5 w-3.5 rounded bg-[var(--wp-border-default)]" />
                                            <div className={`h-3 rounded bg-[var(--wp-border-default)] ${item.labelWidth}`} />
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="space-y-0.5">
                                    {navItems.map((item) => {
                                        const Icon = item.icon;
                                        const isActive = location.pathname === item.path ||
                                            (item.path === '/dashboard/projects' && location.pathname.startsWith('/dashboard/projects'));
                                        return (
                                            <Link
                                                key={item.path}
                                                to={item.path}
                                                aria-current={isActive ? 'page' : undefined}
                                                onClick={() => setSidebarOpen(false)}
                                                className={`h-[30px] px-2 rounded-md text-[12.5px] font-medium flex items-center gap-2 transition-colors ${isActive
                                                    ? 'bg-[var(--wp-bg-active)] text-[var(--wp-text-primary)] [&_svg]:text-[#5e6ad2]'
                                                    : 'text-[var(--wp-text-secondary)] hover:text-[var(--wp-text-primary)] hover:bg-[var(--wp-bg-hover)]'
                                                    }`}
                                            >
                                                <Icon className={`h-3.5 w-3.5 ${isActive ? 'text-[var(--wp-text-primary)]' : 'text-[var(--wp-text-muted)]'}`} />
                                                <span>{item.label}</span>
                                            </Link>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {/* Pinned domains */}
                        <div>
                            <div className="wp-label-section px-2 mb-1.5 uppercase">Pinned domains</div>
                            {isSidebarBusy ? (
                                <div className="h-[28px] rounded-md bg-[var(--wp-bg-subtle)] animate-pulse" />
                            ) : (
                                <div>
                                    {pinnedProjects.length > 0 ? (
                                        <div className="space-y-0.5">
                                            {pinnedProjects.map((project) => (
                                                <Link
                                                    key={project.id}
                                                    to={`/dashboard/projects/${encodeURIComponent(project.name)}`}
                                                    className="h-[28px] px-2 rounded-md text-[12px] flex items-center gap-2 text-[var(--wp-text-secondary)] hover:text-[var(--wp-text-primary)] hover:bg-[var(--wp-bg-hover)] transition-colors truncate"
                                                >
                                                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--wp-status-live)] shrink-0" />
                                                    <span className="truncate">{project.name}</span>
                                                </Link>
                                            ))}
                                        </div>
                                    ) : (
                                        <Link
                                            to="/dashboard/projects"
                                            className="h-[28px] px-2 rounded-md text-[11.5px] text-[var(--wp-text-muted)] hover:text-[var(--wp-text-primary)] hover:bg-[var(--wp-bg-hover)] flex items-center gap-1.5 transition-colors"
                                        >
                                            <span>Pin a domain</span>
                                        </Link>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Recessed Capacity Card */}
                    {cloud && <div className="border border-[var(--wp-border-default)] rounded-md p-2.5 space-y-2 bg-[var(--wp-bg-surface)] shrink-0 mt-2">
                        {isSidebarBusy ? (
                            <div className="space-y-2.5 animate-pulse" aria-label="Loading capacity">
                                <div>
                                    <div className="flex items-center justify-between mb-1.5">
                                        <div className="h-2.5 w-12 bg-[var(--wp-border-subtle)] rounded" />
                                        <div className="h-2.5 w-8 bg-[var(--wp-border-subtle)] rounded" />
                                    </div>
                                    <div className="h-1 w-full bg-[var(--wp-border-default)] rounded-full" />
                                    <div className="h-2 w-24 bg-[var(--wp-border-subtle)] rounded mt-1.5" />
                                </div>
                                <div>
                                    <div className="flex items-center justify-between mb-1.5">
                                        <div className="h-2.5 w-12 bg-[var(--wp-border-subtle)] rounded" />
                                        <div className="h-2.5 w-14 bg-[var(--wp-border-subtle)] rounded" />
                                    </div>
                                    <div className="h-1 w-full bg-[var(--wp-border-default)] rounded-full" />
                                </div>
                                <div className="h-7 w-full bg-[var(--wp-border-subtle)] rounded mt-1" />
                            </div>
                        ) : usageStats.monthlyLimit == null ? (
                            <span className="text-xs text-[var(--wp-text-muted)]">Usage unavailable</span>
                        ) : (
                            <>
                                <div>
                                    <div className="flex items-center justify-between text-[11px] mb-1">
                                        <span className="text-[var(--wp-text-secondary)]">Events</span>
                                        <span className="wp-metric-mono font-medium text-[var(--wp-text-primary)]">
                                            {formatUsagePercent(usageStats?.totalViews, usageStats?.monthlyLimit)}
                                        </span>
                                    </div>
                                    <div className="wp-meter-track">
                                        <div
                                            className="wp-meter-bar"
                                            style={{ width: `${Math.max(usagePercentage, (usageStats?.totalViews || 0) > 0 ? 2 : 0)}%` }}
                                        />
                                    </div>
                                    <p className="wp-metric-mono text-[10.5px] text-[var(--wp-text-muted)] mt-1">
                                        {(usageStats?.totalViews || 0).toLocaleString()} / {formatCompactLimit(usageStats?.monthlyLimit)} views
                                    </p>
                                </div>

                                <div>
                                    <div className="flex items-center justify-between text-[11px] mb-1">
                                        <span className="text-[var(--wp-text-secondary)]">Storage</span>
                                        <span className="wp-metric-mono font-medium text-[var(--wp-text-primary)]">
                                            {formatBytes(usageStats?.storageUsed || 0)}
                                        </span>
                                    </div>
                                    <div className="wp-meter-track">
                                        <div
                                            className="wp-meter-bar"
                                            style={{ width: `${Math.max(storagePct, (usageStats?.storageUsed || 0) > 0 ? 2 : 0)}%` }}
                                        />
                                    </div>
                                </div>

                                <Link to="/dashboard/billing" className="wp-btn wp-btn-secondary h-7 w-full text-xs justify-center mt-1">
                                    Manage plan
                                </Link>
                            </>
                        )}
                    </div>}
                    <a href={documentationUrl()} target="_blank" rel="noopener noreferrer"
                        className="flex shrink-0 items-center gap-2 mt-2 px-2 h-8 text-xs text-[var(--wp-text-secondary)] hover:text-[var(--wp-text-primary)]">
                        <BookOpen size={15} aria-hidden="true" /> Help &amp; Docs
                    </a>
                </aside>
            )}

            {/* Main Studio Viewport */}
            <div className={`flex flex-col min-w-0 h-full overflow-hidden bg-[var(--wp-bg-canvas)] ${isSettingsPage ? 'col-span-full' : ''}`}>
                <main className="flex-1 overflow-auto layout-scroll-content p-3 sm:p-4 min-h-0">
                    <PageTransition>
                        <Outlet key={user.id} context={{ user, initialDashboard, setInitialDashboard, loadUser, loadSidebarData, usageStats, socket, isPageLoading, setIsPageLoading }} />
                    </PageTransition>
                </main>

                <StudioFooter showStatus={Boolean(socket)} connected={connected} />
            </div>
        </div>
    );
}
