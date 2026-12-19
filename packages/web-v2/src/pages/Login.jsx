import { useDeployment } from '../context/deployment';
import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, useLocation, Link } from 'react-router-dom';
import { Mail, Lock, Eye, EyeOff, Loader2 } from 'lucide-react';
import { apiRequest, probeSession } from '../utils/api';
import { setSession, clearSession, isAuthenticated, wasJustLoggedOut, getSafeReturnUrl } from '../utils/auth';
import { useToast } from '../context/ToastContext';
import GoogleLoginButton from '../components/GoogleLoginButton';
import GoogleLoading from '../components/GoogleLoading';
import OTPVerification from '../components/OTPVerification';
import AuthShell, { AuthTabs } from '../components/auth/AuthShell';

export default function Login() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [isGoogleLoading, setIsGoogleLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [showVerification, setShowVerification] = useState(false);
    const { showToast } = useToast();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const location = useLocation();

    const returnUrl = getSafeReturnUrl(searchParams.get('returnUrl') || location.state?.from?.pathname);
    const { cloud } = useDeployment();
    const selectedPlan = cloud && searchParams.get('plan');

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
            await apiRequest('/auth/login', {
                method: 'POST',
                body: JSON.stringify({ email, password }),
            });

            setSession();
            showToast('Welcome back!', 'success');
            navigate(returnUrl, { replace: true });
        } catch (err) {
            if (err.data && err.data.requireVerification) {
                setShowVerification(true);
                return;
            }
            showToast(err.message || 'Login failed', 'error');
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
                showToast('Welcome back!', 'success');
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

    return (
        <AuthShell
            showGlobe
            eyebrow="01 // V2 BETA SIGN IN"
            headline="Understand your traffic, not your users."
            description="Real-time web analytics in one lightweight script. Sign in to inspect active visitors, referrers, and event logs."
        >
            {!showVerification && <AuthTabs active="login" />}

            <div className="noir-panel p-6 sm:p-8">
                {showVerification ? (
                    <OTPVerification
                        email={email}
                        onSuccess={() => navigate(returnUrl, { replace: true })}
                        onBack={() => setShowVerification(false)}
                    />
                ) : (
                    <>
                        {selectedPlan && (
                            <div className="mb-5 flex items-center justify-between rounded-[2px] border border-white/20 bg-[#141414] px-3 py-2 font-mono text-[11px]">
                                <span className="uppercase tracking-[0.12em] text-[#969690]">Selected plan</span>
                                <span className="font-semibold uppercase tracking-[0.12em] text-[#FFFFFF]">
                                    {selectedPlan}
                                </span>
                            </div>
                        )}

                        <div className="mb-6">
                            <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[#FFFFFF]">
                                Welcome back
                            </h1>
                            <p className="mt-1.5 text-sm text-[#969690]">
                                Enter your credentials for your V2 Beta workspace.
                            </p>
                        </div>

                        <form onSubmit={handleSubmit} className="space-y-5">
                            <div className="space-y-4">
                                <div>
                                    <label className="noir-label" htmlFor="login-email">Email address</label>
                                    <div className="relative">
                                        <input
                                            id="login-email"
                                            type="email"
                                            required
                                            autoComplete="email"
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            className="noir-field peer !pl-10"
                                            placeholder="name@company.com"
                                        />
                                        <Mail
                                            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#969690] transition-colors peer-focus:text-[#FFFFFF]"
                                            aria-hidden="true"
                                        />
                                    </div>
                                </div>

                                <div>
                                    <div className="mb-2 flex items-center justify-between">
                                        <label className="noir-label !mb-0" htmlFor="login-password">Password</label>
                                        <Link
                                            to="/forgot-password"
                                            className="font-mono text-xs text-[#C8C8C4] underline-offset-4 transition-colors hover:text-[#FFFFFF] hover:underline"
                                        >
                                            Forgot password?
                                        </Link>
                                    </div>
                                    <div className="relative">
                                        <input
                                            id="login-password"
                                            type={showPassword ? 'text' : 'password'}
                                            required
                                            autoComplete="current-password"
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            className="noir-field peer !pl-10 !pr-11"
                                            placeholder="••••••••"
                                        />
                                        <Lock
                                            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#969690] transition-colors peer-focus:text-[#FFFFFF]"
                                            aria-hidden="true"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword(!showPassword)}
                                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                                            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-[2px] p-1 text-[#969690] transition-colors hover:text-[#FFFFFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF]"
                                        >
                                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={loading}
                                className="noir-btn noir-btn-primary w-full"
                            >
                                {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : 'Sign in'}
                            </button>

                            <GoogleLoginButton options={googleOptions} label="Or continue with" />
                        </form>
                    </>
                )}
            </div>
        </AuthShell>
    );
}
