/**
 * TypeScript declarations for `@webpulse/utilities`.
 */

export type CanonicalAppType = 'v1' | 'v2' | 'beta' | 'marketing' | 'api' | 'cdn';

export interface CanonicalUrlOptions {
  env?: Record<string, string | undefined>;
  isProdDomain?: boolean;
  hostname?: string;
}

export interface TrustedOriginOptions {
  allowEmpty?: boolean;
  extraOrigins?: readonly string[];
  trustedHosts?: ReadonlySet<string> | readonly string[];
  includeDevOrigins?: boolean;
}

export interface SafeReturnUrlOptions {
  currentOrigin?: string;
  trustedHosts?: ReadonlySet<string> | readonly string[];
}

export interface TrackingIdValidationOptions {
  allowAuto?: boolean;
  allowApiKey?: boolean;
}

export interface GenerateTrackingSnippetsOptions {
  trackingId?: string;
  trackingUrl?: string;
  apiBaseUrl?: string;
  cdnUrl?: string;
  _user?: unknown;
  project?: {
    name?: string;
  };
}

export type TrackingSnippetType =
  | 'vanilla'
  | 'vanilla-count'
  | 'html'
  | 'cdn'
  | 'api'
  | 'react'
  | 'react-footer'
  | 'nextjs'
  | 'vue'
  | 'node'
  | 'php'
  | 'python'
  | 'curl';

export interface TrackingSnippets {
  vanilla: string;
  'vanilla-count': string;
  html: string;
  cdn: string;
  api: string;
  react: string;
  'react-footer': string;
  nextjs: string;
  vue: string;
  node: string;
  php: string;
  python: string;
  curl: string;
}

export declare function stripTrailingSlashes(value: string): string;
export declare function normalizeOrigin(origin: string): string;
export declare function isValidHttpOrigin(value: string): boolean;
export declare function isTrustedOrigin(
  origin: string | null | undefined,
  options?: TrustedOriginOptions
): boolean;
export declare function getSafeReturnUrl(
  target: string | null | undefined,
  fallback?: string,
  currentOriginOrOptions?: string | SafeReturnUrlOptions
): string;
export declare function getCanonicalAppUrl(
  type?: CanonicalAppType | (string & {}),
  options?: CanonicalUrlOptions
): string;

export declare function isValidTrackingId(
  value: unknown,
  options?: TrackingIdValidationOptions
): boolean;
export declare function isSafeApiKey(value: unknown): boolean;
export declare function isSecretApiKey(value: unknown): boolean;
export declare function generateTrackingSnippets(
  options?: GenerateTrackingSnippetsOptions
): TrackingSnippets;
export declare const getSnippets: typeof generateTrackingSnippets;
export declare function getSnippetLanguage(snippetType: TrackingSnippetType | string): string;
export declare function mountLocalTracker(options?: {
  trackingId?: string;
  isDev?: boolean;
}): boolean;

export declare function addWebPulseSources(input?: string, sources?: { script?: string; connect?: string }): { policy?: string; error?: string };

export declare function documentationUrl(route?: string): string;
export declare function statusFields(entries: Iterable<[string, unknown]>): Record<string, string | boolean | number | string[]>;
export declare function statusLink(origin: string, slug: string): string | null;
export declare function nextIncidentState(state: string): string | null;
