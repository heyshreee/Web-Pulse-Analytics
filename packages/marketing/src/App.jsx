import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary';
import Spinner from './components/Spinner';
import ScrollToTop from './components/ScrollToTop';
import { ThemeSync } from './context/ThemeProvider';
import { getCanonicalAppUrl } from './utils/urls';
import './App.css';

// Lazy-loaded marketing pages
const Landing = lazy(() => import('./pages/Landing'));
const Deployment = lazy(() => import('./pages/Deployment'));
const Pricing = lazy(() => import('./pages/Pricing'));
const Blog = lazy(() => import('./pages/Blog'));
const Legal = lazy(() => import('./pages/Legal'));
const Features = lazy(() => import('./pages/Features'));
const API = lazy(() => import('./pages/API'));
const Integrations = lazy(() => import('./pages/Integrations'));
const Security = lazy(() => import('./pages/Security'));
const DocsLayout = lazy(() => import('./pages/docs/DocsLayout'));
const DocsIndex = lazy(() => import('./pages/docs/DocsIndex'));
const DocPage = lazy(() => import('./pages/docs/DocPage'));
const Community = lazy(() => import('./pages/Community'));
const HelpCenter = lazy(() => import('./pages/HelpCenter'));
const NotFound = lazy(() => import('./pages/NotFound'));

/**
 * Redirect handler for stable V1 console / authentication routes when accessed
 * from the marketing site domain. Respects VITE_V1_APP_URL / VITE_APP_URL, falling back to
 * https://app.webpulseanalytics.tech on production or http://localhost:5173 locally.
 * Preserves query parameters (?plan=..., ?returnUrl=...).
 *
 * Uses window.location.replace so that history is not polluted with redirect stubs,
 * allowing browser 'Back' to return directly to the marketing page.
 */
function V1Redirect({ target }) {
    const { pathname, search, hash } = useLocation();
    useEffect(() => {
        const v1Url = getCanonicalAppUrl('v1');
        window.location.replace(`${v1Url}${target ?? pathname}${search}${hash}`);
    }, [target, pathname, search, hash]);
    return null;
}

/**
 * Redirect handler for optional V2 Beta console / authentication routes when accessed
 * from the marketing site domain. Respects VITE_V2_APP_URL, falling back to
 * https://beta.webpulseanalytics.tech on production or http://localhost:5175 locally.
 * Preserves query parameters (?plan=..., ?returnUrl=...).
 *
 * Uses window.location.replace to prevent back-button redirect loops.
 */
function V2BetaRedirect({ target = '/dashboard' }) {
    useEffect(() => {
        const v2Url = getCanonicalAppUrl('v2');
        const search = window.location.search || '';
        const cleanTarget = target.startsWith('/') ? target : `/${target}`;
        window.location.replace(`${v2Url}${cleanTarget}${search}`);
    }, [target]);
    return null;
}

function App() {
    return (
        <ErrorBoundary>
            <BrowserRouter>
                <div className="min-h-dvh">
                    <ScrollToTop />
                    <ThemeSync />
                    <Suspense fallback={<Spinner />}>
                        <Routes>
                            {/* Canonical Marketing Routes */}
                            {window.location.hostname === 'www.docs.webpulseanalytics.tech' ? (
                                <Route path="/" element={<DocsLayout />}>
                                    <Route index element={<DocsIndex />} />
                                </Route>
                            ) : <Route path="/" element={<Landing />} />}
                            <Route path="/cloud" element={<Deployment />} />
                            <Route path="/self-hosted" element={<Deployment selfHosted />} />
                            <Route path="/pricing" element={<Pricing />} />
                            <Route path="/features" element={<Features />} />
                            <Route path="/blog" element={<Blog />} />
                            <Route path="/about" element={<Navigate to="/community" replace />} />
                            <Route path="/contact" element={<Navigate to="/help" replace />} />
                            <Route path="/community" element={<Community />} />
                            <Route path="/help" element={<HelpCenter />} />
                            <Route path="/security" element={<Security />} />
                            <Route path="/privacy" element={<Legal type="privacy" />} />
                            <Route path="/terms" element={<Legal type="terms" />} />
                            <Route path="/cookies" element={<Legal type="cookies" />} />
                            <Route path="/api" element={<API />} />
                            <Route path="/integrations" element={<Integrations />} />

                            {/* Documentation Rail */}
                            <Route path="/docs" element={<DocsLayout />}>
                                <Route index element={<DocsIndex />} />
                                <Route path="deployment" element={<DocPage slug="deployment" />} />
                                <Route path="getting-started" element={<DocPage slug="getting-started" />} />
                                <Route path="tracking" element={<DocPage slug="tracking" />} />
                                <Route path="tracking/events" element={<DocPage slug="tracking-events" />} />
                                <Route path="api" element={<DocPage slug="api" />} />
                                <Route path="api/authentication" element={<DocPage slug="api-authentication" />} />
                                <Route path="api/events" element={<DocPage slug="api-events" />} />
                                <Route path="api/analytics" element={<DocPage slug="api-analytics" />} />
                                <Route path="javascript" element={<DocPage slug="javascript" />} />
                                <Route path="guides" element={<DocPage slug="guides" />} />
                                <Route path="guides/react" element={<DocPage slug="guide-react" />} />
                                <Route path="security" element={<DocPage slug="security" />} />
                            </Route>

                            {/* Primary Stable (V1) Console & Authentication Redirects */}
                            <Route path="/login" element={<V1Redirect target="/login" />} />
                            <Route path="/register" element={<V1Redirect target="/register" />} />
                            <Route path="/verify-email" element={<V1Redirect />} />
                            <Route path="/forgot-password" element={<V1Redirect />} />
                            <Route path="/reset-password" element={<V1Redirect />} />
                            <Route path="/dashboard/*" element={<V1Redirect />} />

                            {/* Explicit V1 Route Aliases */}
                            <Route path="/v1/login" element={<V1Redirect target="/login" />} />
                            <Route path="/v1/register" element={<V1Redirect target="/register" />} />
                            <Route path="/v1" element={<V1Redirect target="/dashboard" />} />
                            <Route path="/v1/*" element={<V1Redirect target="/dashboard" />} />

                            {/* Optional Beta (V2) Console & Authentication Redirects */}
                            <Route path="/beta/login" element={<V2BetaRedirect target="/login" />} />
                            <Route path="/beta/register" element={<V2BetaRedirect target="/register" />} />
                            <Route path="/beta" element={<V2BetaRedirect target="/dashboard" />} />
                            <Route path="/beta/*" element={<V2BetaRedirect target="/dashboard" />} />

                            {/* Fallback 404 */}
                            <Route path="*" element={<NotFound />} />
                        </Routes>
                    </Suspense>
                </div>
            </BrowserRouter>
        </ErrorBoundary>
    );
}

export default App;
