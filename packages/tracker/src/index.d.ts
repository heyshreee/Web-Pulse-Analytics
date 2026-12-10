export declare const TRACKER_SDK_VERSION: '1.0.0';
export declare const SUPPORTED_API_VERSION: 'v1';
export declare const DEFAULT_API_BASE_URL: 'https://api.webpulseanalytics.tech/api/v1';
export declare const CDN_TRACKER_URL: 'https://cdn.webpulseanalytics.tech/tracker.js';

export declare const UUID_REGEX: RegExp;
export declare const TRK_ID_REGEX: RegExp;
export declare const WPK_KEY_REGEX: RegExp;

export declare class TrackerValidationError extends Error {
  code: string;
  statusCode: number;
  constructor(message: string, code: string, statusCode?: number);
}

export interface TrackingIdValidationResult {
  valid: boolean;
  trackingId?: string;
  kind?: 'auto' | 'uuid' | 'trk' | 'wpk';
  error?: string;
}

export interface ApiBaseUrlValidationOptions {
  allowedOrigins?: string[];
}

export interface ApiBaseUrlValidationResult {
  valid: boolean;
  origin?: string;
  apiBaseUrl?: string;
  error?: string;
}

export interface RenderTrackerScriptOptions {
  trackingId?: string | null;
  apiBaseUrl?: string;
  minified?: boolean;
  allowedOrigins?: string[];
}

export interface BuildTrackerBundleOptions {
  outDir?: string;
  write?: boolean;
  minified?: boolean;
  trackingId?: string | null;
  apiBaseUrl?: string;
  allowedOrigins?: string[];
}

export interface BuildTrackerBundleResult {
  version: string;
  code: string;
  unminifiedCode: string;
  minifiedCode: string;
  outDir?: string;
  files?: string[];
}

export declare function validateTrackingId(value: unknown): TrackingIdValidationResult;
export declare function isValidTrackingId(value: unknown): value is string;
export declare function assertValidTrackingId(value: unknown): string;

export declare function validateApiBaseUrl(
  value: unknown,
  options?: ApiBaseUrlValidationOptions
): ApiBaseUrlValidationResult;
export declare function isValidApiBaseUrl(
  value: unknown,
  options?: ApiBaseUrlValidationOptions
): value is string;
export declare function assertValidApiBaseUrl(
  value: unknown,
  options?: ApiBaseUrlValidationOptions
): string;

export declare function safeJsonLiteral(value: unknown): string;
export declare function getTrackerBundleSync(options?: { minified?: boolean }): string;
export declare function renderTrackerScript(options?: RenderTrackerScriptOptions): string;
export declare function buildTrackerBundle(
  options?: BuildTrackerBundleOptions
): Promise<BuildTrackerBundleResult>;

export interface TrackerInitOptions {
  apiBaseUrl?: string;
  endpoint?: string;
}

export interface TrackerEventMetadata {
  event_id?: string;
  url?: string;
  title?: string;
  referrer?: string;
  category?: string;
  properties?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface WebPulseTrackerFunction {
  (command: 'init', trackingId: string, options?: TrackerInitOptions): boolean;
  (command: 'track', eventName?: string, metadata?: TrackerEventMetadata): boolean;
  q?: Array<IArguments | unknown[]>;
  version?: string;
}
