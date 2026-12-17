import {
  ALLOWED_TRACK_SITE_VALUES,
  API_V1_PREFIX,
  CANONICAL_DOMAINS,
  SAFE_API_KEY_REGEX,
  SECRET_API_KEY_REGEX,
  TRACKING_ID_REGEX,
} from '@webpulse/constants';
import { isValidHttpOrigin, stripTrailingSlashes } from './urls.js';

export { isValidHttpOrigin };

const SAFE_SNIPPET_ID_REGEX = /^[A-Za-z0-9_-]{1,128}$/;
const UNSAFE_SNIPPET_CHAR_REGEX = /[\u0000-\u001f\u007f"'<>`\\]/;

/**
 * Validates a public tracking ID (`trk_...`, UUID, or `"auto"` by default;
 * optionally accepts secret `wpk_...` keys when `allowApiKey` is true).
 */
export function isValidTrackingId(value, options = {}) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 128) {
    return false;
  }

  const { allowAuto = true, allowApiKey = false } = options;

  if (allowAuto && ALLOWED_TRACK_SITE_VALUES.includes(value)) {
    return true;
  }
  if (TRACKING_ID_REGEX.test(value)) {
    return true;
  }
  if (allowApiKey && SECRET_API_KEY_REGEX.test(value)) {
    return true;
  }

  return false;
}

/**
 * Validates that an API key or tracking identifier contains only safe token
 * characters (`A-Z`, `a-z`, `0-9`, `_`, `-`, length 4..128) so it cannot inject
 * PostgREST `.or()` filter operators (`.`, `,`, `(`, `)`) or script markup.
 */
export function isSafeApiKey(value) {
  return typeof value === 'string' && SAFE_API_KEY_REGEX.test(value);
}

/**
 * Validates a private server-side API key (`wpk_...`).
 */
export function isSecretApiKey(value) {
  return typeof value === 'string' && SECRET_API_KEY_REGEX.test(value);
}

function sanitizeTrackingIdForSnippet(trackingId) {
  if (trackingId === undefined || trackingId === null || trackingId === '') {
    return 'trk_your_tracking_id';
  }
  if (typeof trackingId !== 'string' || /^wpk_/i.test(trackingId) || !SAFE_SNIPPET_ID_REGEX.test(trackingId)) {
    throw new TypeError('Invalid trackingId: contains unsafe characters');
  }
  return trackingId;
}

function sanitizeSnippetUrl(rawUrl, fieldName) {
  if (typeof rawUrl !== 'string') {
    throw new TypeError(`${fieldName} must be a string`);
  }
  const trimmed = stripTrailingSlashes(rawUrl.trim());
  if (
    !trimmed ||
    UNSAFE_SNIPPET_CHAR_REGEX.test(trimmed) ||
    /^(?:javascript|data|vbscript):/i.test(trimmed)
  ) {
    throw new TypeError(`Invalid ${fieldName}: contains unsafe URL characters or scheme`);
  }
  return trimmed;
}

function deriveApiBaseUrl({ apiBaseUrl, trackingUrl, trackingId }) {
  if (apiBaseUrl) {
    return sanitizeSnippetUrl(apiBaseUrl, 'apiBaseUrl');
  }
  if (trackingUrl) {
    const cleanTrackingUrl = sanitizeSnippetUrl(trackingUrl, 'trackingUrl');
    const suffix = `/track/${trackingId}`;
    if (cleanTrackingUrl.endsWith(suffix)) {
      return cleanTrackingUrl.slice(0, -suffix.length);
    }
    return cleanTrackingUrl.replace(/\/track\/[^/]+$/, '');
  }
  return `${CANONICAL_DOMAINS.API}${API_V1_PREFIX}`;
}

/**
 * Generates parameterized integration snippets for HTML, CDN, REST API, React,
 * Next.js, Vue, Node.js, PHP, Python, and cURL without side effects.
 * Preserves existing `getSnippets({ trackingId, trackingUrl, _user, project })` outputs.
 */
export function generateTrackingSnippets({
  trackingId,
  trackingUrl,
  apiBaseUrl,
  cdnUrl = CANONICAL_DOMAINS.CDN_TRACKER_URL,
  _user,
  project,
} = {}) {
  const safeId = sanitizeTrackingIdForSnippet(trackingId);
  const resolvedApiBase = deriveApiBaseUrl({ apiBaseUrl, trackingUrl, trackingId: safeId });
  const resolvedTrackingUrl = trackingUrl
    ? sanitizeSnippetUrl(trackingUrl, 'trackingUrl')
    : `${resolvedApiBase}/track/${safeId}`;
  const resolvedCdnUrl = sanitizeSnippetUrl(cdnUrl, 'cdnUrl');

  const scriptUrl = `${resolvedApiBase}/track/script.js`;
  const eventsUrl = `${resolvedApiBase}/track/events`;
  const countUrl = `${resolvedApiBase}/analytics/count`;
  const safeProjectName = String(project?.name || 'Your Project')
    .replace(/[\r\n]/g, ' ')
    .replace(/\*\//g, '* /')
    .slice(0, 120);

  const vanillaSnippet = `<!-- WebPulse Analytics Vanilla JS Integration (duplicate-safe) -->
<script>
  (function () {
    if (window.tracker && window.tracker.__webpulseInitialized) return;
    if (document.querySelector('script[data-webpulse-tracker="true"]')) return;
    var s = document.createElement('script');
    s.defer = true;
    s.src = "${scriptUrl}";
    s.setAttribute('data-site', '${safeId}');
    s.setAttribute('data-webpulse-tracker', 'true');
    document.head.appendChild(s);
  })();
</script>`;

  const htmlSnippet = `<script
  defer
  src="${scriptUrl}"
  data-site="${safeId}">
</script>`;

  const cdnSnippet = `<script
  defer
  src="${resolvedCdnUrl}"
  data-site="${safeId}">
</script>`;

  const vanillaCountSnippet = `<div id="visitor-count">Loading...</div>
<script>
async function trackAndCount() {
  const res = await fetch("${resolvedTrackingUrl}", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      pageUrl: window.location.href,
      title: document.title
    })
  });
  const data = await res.json();
  if (data.count !== undefined) {
    document.getElementById("visitor-count").innerText = data.count + " Visits";
  }
}
trackAndCount();
</script>`;

  const reactFragmentSnippet = `// WebPulse Analytics Provider for React (StrictMode & duplicate-safe)
import { useEffect } from 'react';

export default function AnalyticsProvider({ children }) {
  useEffect(() => {
    if (window.tracker?.__webpulseInitialized) return;
    if (document.querySelector('script[data-webpulse-tracker="true"]')) return;

    const script = document.createElement('script');
    script.src = "${resolvedCdnUrl}";
    script.defer = true;
    script.setAttribute('data-site', '${safeId}');
    script.setAttribute('data-webpulse-tracker', 'true');
    document.head.appendChild(script);
  }, []);

  return children;
}`;

  const nextjsSnippet = `'use client';

import Script from 'next/script';

// data-site auto-initializes and hooks Next.js App Router navigation once
export function WebPulseAnalytics() {
  return (
    <Script
      id="webpulse-tracker"
      src="${resolvedCdnUrl}"
      strategy="afterInteractive"
      data-site="${safeId}"
    />
  );
}`;

  const nextjsPagesSnippet = `import type { AppProps } from 'next/app';
import Script from 'next/script';

// Next.js Pages Router (pages/_app.tsx) — duplicate-safe via Script id
export default function App({ Component, pageProps }: AppProps) {
  return (
    <>
      <Script
        id="webpulse-tracker"
        src="${resolvedCdnUrl}"
        strategy="afterInteractive"
        data-site="${safeId}"
      />
      <Component {...pageProps} />
    </>
  );
}`;

  const reactFooterSnippet = `import React, { useEffect, useState } from "react";

/**
 * Modern Visitor Counter Footer
 * Implementation for: ${safeProjectName}
 */
export default function VisitorCounter() {
  const [visits, setVisits] = useState("Loading...");

  useEffect(() => {
    async function trackAndLoad() {
      try {
        // Unified Call: Records visit AND returns updated count
        const res = await fetch("${resolvedTrackingUrl}", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pageUrl: window.location.href,
            title: document.title,
            referrer: document.referrer
          })
        });

        const data = await res.json();
        if (data.count !== undefined) {
          setVisits(\`\${data.count} Visits\`);
        }
      } catch (e) {
        setVisits("0 Visits");
      }
    }

    trackAndLoad();
    const interval = setInterval(trackAndLoad, 30000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="flex items-center gap-2 text-xs text-slate-400 font-medium">
      <span className="relative flex h-2 w-2">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
        <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500"></span>
      </span>
      <span>{visits}</span>
    </div>
  );
}`;

  const apiSnippet = `// Direct WebPulse REST Ingestion & Count API (fetch)
await fetch("${eventsUrl}", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "x-api-key": "${safeId}"
  },
  body: JSON.stringify({
    event: "page_view",
    url: "https://example.com",
    referrer: "https://google.com"
  })
});

const countRes = await fetch("${countUrl}", {
  headers: { "x-api-key": "${safeId}" }
});
const { count } = await countRes.json();`;

  const nodeSnippet = `// Server-Side Integration (Node.js) — keep private wpk_* API keys server-side only
const apiKey = process.env.WEBPULSE_API_KEY || '${safeId}';

async function trackServerEvent() {
  const res = await fetch("${eventsUrl}", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey
    },
    body: JSON.stringify({
      event: "page_view",
      url: "https://example.com",
      title: "Home Page"
    })
  });
  return res.json();
}

// Analytics Only (Read-only)
async function getCount() {
  const res = await fetch("${countUrl}", {
    headers: { "x-api-key": apiKey }
  });
  const data = await res.json();
  return data.count;
}`;

  const phpSnippet = `<?php
// Server-Side Integration (PHP) — use private wpk_* API key in env for production
$apiKey = getenv('WEBPULSE_API_KEY') ?: '${safeId}';

// 1. Track Event
$data = [
    'event' => 'page_view',
    'url' => 'https://example.com',
    'referrer' => 'https://google.com'
];

$options = [
    'http' => [
        'header'  => "Content-Type: application/json\\r\\nx-api-key: {$apiKey}\\r\\n",
        'method'  => 'POST',
        'content' => json_encode($data),
    ],
];

$context  = stream_context_create($options);
file_get_contents("${eventsUrl}", false, $context);

// 2. Get Count
$count_opts = [
    'http' => [ 'header' => "x-api-key: {$apiKey}\\r\\n" ]
];
$count_ctx = stream_context_create($count_opts);
$res = file_get_contents("${countUrl}", false, $count_ctx);
$data = json_decode($res, true);
echo $data['count'];
?>`;

  const pythonSnippet = `import os
import requests

# Server-Side Integration (Python) — use private wpk_* API key in env for production
api_key = os.environ.get("WEBPULSE_API_KEY", "${safeId}")
headers = { "x-api-key": api_key }

# 1. Track Event
requests.post("${eventsUrl}", json={
    "event": "page_view",
    "url": "https://example.com"
}, headers=headers, timeout=5)

# 2. Get Count
res = requests.get("${countUrl}", headers=headers, timeout=5)
print(res.json()["count"])`;

  const curlGuide = `# Server-Side / Direct API Verification (cURL)
# Replace x-api-key with your private wpk_* API key for server-to-server calls

# 1. Track Visit & Get Count (Unified)
curl.exe -X POST ${resolvedTrackingUrl} \`
  -H "Content-Type: application/json" \`
  -d '{"pageUrl": "https://example.com", "title": "Home Page"}'

# 2. Get Count Only (Read-only)
curl.exe ${countUrl} -H "x-api-key: ${safeId}"

# 3. Track Custom Event
curl.exe -X POST ${eventsUrl} \`
  -H "x-api-key: ${safeId}" \`
  -H "Content-Type: application/json" \`
  -d '{"event": "button_click", "url": "https://example.com"}'`;

  const vueSnippet = `<template>
  <div class="visitor-count">
    Total Views: {{ count }}
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue';

const count = ref('Loading...');

onMounted(() => {
  // 1. Initialize Global CDN Tracker SDK once (duplicate-safe)
  if (!window.tracker?.__webpulseInitialized && !document.querySelector('script[data-webpulse-tracker="true"]')) {
    const script = document.createElement('script');
    script.src = "${resolvedCdnUrl}";
    script.defer = true;
    script.setAttribute('data-site', '${safeId}');
    script.setAttribute('data-webpulse-tracker', 'true');
    document.head.appendChild(script);
  }

  // 2. Fetch Live Count
  async function loadCount() {
    try {
      const res = await fetch("${countUrl}", {
        headers: { "x-api-key": "${safeId}" }
      });
      const data = await res.json();
      count.value = data.count + " Views";
    } catch (e) {
      count.value = "0 Views";
    }
  }

  loadCount();
});
</script>`;

  return {
    vanilla: vanillaSnippet,
    'vanilla-count': vanillaCountSnippet,
    html: htmlSnippet,
    cdn: cdnSnippet,
    api: apiSnippet,
    react: reactFragmentSnippet,
    'react-footer': reactFooterSnippet,
    nextjs: nextjsSnippet,
    'nextjs-pages': nextjsPagesSnippet,
    vue: vueSnippet,
    node: nodeSnippet,
    php: phpSnippet,
    python: pythonSnippet,
    curl: curlGuide,
  };
}

export const getSnippets = generateTrackingSnippets;

const SNIPPET_LANGUAGES = Object.freeze({
  react: 'javascript',
  'react-footer': 'javascript',
  nextjs: 'javascript',
  'nextjs-pages': 'javascript',
  node: 'javascript',
  api: 'javascript',
  vue: 'html',
  php: 'php',
  python: 'python',
  curl: 'powershell',
  vanilla: 'html',
  'vanilla-count': 'html',
  html: 'html',
  cdn: 'html',
});

export function getSnippetLanguage(snippetType) {
  return SNIPPET_LANGUAGES[snippetType] || 'html';
}

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1']);

/**
 * Mounts the WebPulse browser tracker once in local development on localhost
 * without affecting production builds or duplicating scripts under StrictMode.
 */
export function mountLocalTracker({
  trackingId,
  isDev = false,
} = {}) {
  if (!isDev || typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  if (!LOCAL_HOSTNAMES.has(window.location?.hostname)) {
    return false;
  }
  if (!trackingId || !isValidTrackingId(trackingId, { allowAuto: false })) {
    return false;
  }
  if (/^\/(reset-password|verify-email|auth)(\/|$)/.test(window.location.pathname)) {
    return false;
  }
  if (document.querySelector('script[data-webpulse-local-tracker="true"]')) {
    return false;
  }

  const script = document.createElement('script');
  script.defer = true;
  script.src = API_V1_PREFIX + '/track/script.js';
  script.setAttribute('data-site', trackingId);
  script.setAttribute('data-webpulse-local-tracker', 'true');
  (document.head || document.body || document.documentElement).appendChild(script);
  return true;
}
