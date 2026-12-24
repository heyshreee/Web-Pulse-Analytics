import { useDeployment } from '../context/deployment';
import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
// eslint-disable-next-line no-unused-vars -- `motion` is only used as a JSX member expression
import { motion, useReducedMotion } from 'framer-motion';
import { Mail, Lock, Loader2, User, Eye, EyeOff } from 'lucide-react';
import { apiRequest, probeSession } from '../utils/api';
import { setSession, clearSession, isAuthenticated, wasJustLoggedOut, getSafeReturnUrl } from '../utils/auth';
import { useToast } from '../context/ToastContext';
import GoogleLoginButton from '../components/GoogleLoginButton';
import GoogleLoading from '../components/GoogleLoading';
import AuthShell, { AuthTabs } from '../components/marketing/AuthShell';
import OTPVerification from '../components/OTPVerification';

export default function Register() {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [isGoogleLoading, setIsGoogleLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [showVerification, setShowVerification] = useState(false);
    const { showToast } = useToast();
    const navigate = useNavigate();
    const { cloud, community } = useDeployment();
    const [searchParams] = useSearchParams();
    const location = useLocation();
    const reduceMotion = useReducedMotion();

    const returnUrl = getSafeReturnUrl(searchParams.get('returnUrl') || location.state?.from?.pathname);

    useEffect(() => {
        if (location.state?.loggedOut || wasJustLoggedOut()) {
            clearSession();
            return;
        }
        if (location.state?.sessionChecked && !isAuthenticated()) {
            return;
        }

        let isMounted = true;
        // Verify active HttpOnly session with backend rather than trusting localStorage alone.
        probeSession()
            .then((data) => {
                if (isMounted && data?.authenticated && data?.user?.id) {
                    setSession();
                    navigate(returnUrl, { replace: true });
                } else if (isMounted) {
                    clearSession();
                }
            })
            .catch((err) => {
                if (isMounted && err?.status !== 503) {
                    clearSession();
                }
            });

        return () => {
            isMounted = false;
        };
    }, [location.state, navigate, returnUrl]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);

        try {
            const data = await apiRequest('/auth/register', {
                method: 'POST',
                body: JSON.stringify({ name, email, password }),
            });

            if (data.requireVerification) {
                showToast(data.message || 'Please verify your email', 'success');
                setShowVerification(true);
                return;
            }

            // Auto-login after registration (fallback if no verification needed)
            await apiRequest('/auth/login', {
                method: 'POST',
                body: JSON.stringify({ email, password }),
            });
            // The session is delivered as an HttpOnly cookie; the browser
            // only keeps a non-sensitive flag that a session exists.
            setSession();
            showToast('Account created successfully!', 'success');
            navigate(returnUrl, { replace: true });
        } catch (err) {
            showToast(err.message, 'error');
        } finally {
            setLoading(false);
        }
    };

    const googleOptions = {
        onSuccess: async (response) => {
            setIsGoogleLoading(true);
            try {
                await apiRequest('/auth/google-login', {
                    method: 'POST',
                    body: JSON.stringify({
                        token: response.access_token,
                        code: response.code,
                        idToken: response.id_token
                    }),
                });

                setSession();
                showToast('Account created successfully!', 'success');
                navigate(returnUrl, { replace: true });
            } catch (err) {
                showToast(err.message || 'Google login failed', 'error');
                setIsGoogleLoading(false);
            }
        },
        onError: () => {
            showToast('Google login failed', 'error');
            setIsGoogleLoading(false);
        },
        onNonOAuthError: () => {
            setIsGoogleLoading(false);
        }
    };

    if (isGoogleLoading) {
        return <GoogleLoading />;
    }

    const selectedPlan = cloud && searchParams.get('plan');

    return (
        <AuthShell
            showGlobe
            useDemoColors
            eyebrow="01 // CREATE ACCOUNT"
            headline={community ? 'Set up your self-hosted workspace.' : cloud ? 'Start on Nano. Live in two minutes.' : 'Set up your workspace.'}
            description="No credit card required. Generate a project key, drop the script into your app, and watch the first event land."
        >
            {!showVerification && <AuthTabs active="register" />}

            <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={reduceMotion ? { duration: 0 } : { duration: 0.28, ease: 'easeOut' }}
                className="mkt-panel p-6 sm:p-8"
            >
                {showVerification ? (
                    <OTPVerification
                        email={email}
                        onSuccess={() => navigate(returnUrl, { replace: true })}
                        onBack={() => setShowVerification(false)}
                    />
                ) : (
                    <>
                        {selectedPlan && (
                            <div className="mb-5 flex items-center justify-between rounded-md border border-white/20 bg-[#141414] px-3 py-2 font-mono text-[11px]">
                                <span className="uppercase tracking-[0.12em] text-[#8A8F98]">Selected plan</span>
                                <span className="font-semibold uppercase tracking-[0.12em] text-[#FFFFFF]">
                                    {selectedPlan}
                                </span>
                            </div>
                        )}

                        <div className="mb-6">
                            <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[#FFFFFF]">
                                Create account
                            </h1>
                            <p className="mt-1.5 text-sm text-[#8A8F98]">
                                {community ? 'Create an account on this self-hosted Community Edition server.' : cloud ? 'Start tracking with a free Nano workspace on WebPulse Cloud.' : 'Create your WebPulse account.'}
                            </p>
                        </div>

                        <form onSubmit={handleSubmit} className="space-y-5">
                            <div className="space-y-4">
                                <div>
                                    <label htmlFor="register-name" className="mkt-label">Full name</label>
                                    <div className="relative">
                                        <input
                                            id="register-name"
                                            type="text"
                                            required
                                            autoComplete="name"
                                            value={name}
                                            onChange={(e) => setName(e.target.value)}
                                            className="mkt-field peer !pl-10"
                                            placeholder="Jane Doe"
                                        />
                                        <User
                                            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A8F98] transition-colors peer-focus:text-[#FFFFFF]"
                                            aria-hidden="true"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label htmlFor="register-email" className="mkt-label">Email address</label>
                                    <div className="relative">
                                        <input
                                            id="register-email"
                                            type="email"
                                            required
                                            autoComplete="email"
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            className="mkt-field peer !pl-10"
                                            placeholder="name@company.com"
                                        />
                                        <Mail
                                            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A8F98] transition-colors peer-focus:text-[#FFFFFF]"
                                            aria-hidden="true"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label htmlFor="register-password" className="mkt-label">Password</label>
                                    <div className="relative">
                                        <input
                                            id="register-password"
                                            type={showPassword ? "text" : "password"}
                                            required
                                            minLength={6}
                                            autoComplete="new-password"
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            className="mkt-field peer !pl-10 !pr-11"
                                            placeholder="Minimum 6 characters"
                                        />
                                        <Lock
                                            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A8F98] transition-colors peer-focus:text-[#FFFFFF]"
                                            aria-hidden="true"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword(!showPassword)}
                                            aria-label={showPassword ? "Hide password" : "Show password"}
                                            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#8A8F98] transition-colors hover:text-[#FFFFFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF]"
                                        >
                                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={loading}
                                className="mkt-btn mkt-btn-primary mkt-btn-lg w-full"
                            >
                                {loading ? (
                                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                ) : (
                                    'Create free account'
                                )}
                            </button>

                            <GoogleLoginButton options={googleOptions} label="Or continue with" />
                        </form>
                    </>
                )}
            </motion.div>
        </AuthShell>
    );
}
