export var TRACKER_SDK_VERSION = '1.0.0';
var DEFAULT_API_BASE_URL = 'https://api.webpulseanalytics.tech/api/v1';
var CDN_HOST = 'cdn.webpulseanalytics.tech';
var DEDUPE_WINDOW_MS = 1000;
var MAX_SEEN_EVENT_IDS = 200;

var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var TRK_RE = /^trk_[A-Za-z0-9_-]{2,64}$/;
var WPK_RE = /^wpk_[A-Za-z0-9_-]{4,128}$/;
var SAFE_PATH_RE = /^(\/[A-Za-z0-9._~-]*)*$/;
var FALLBACK_URL_RE = /^(https?:\/\/(?:[A-Za-z0-9.-]+|\[[0-9a-f:]+\])(?::\d+)?)((?:\/[A-Za-z0-9._~-]*)*)\/?$/i;

export function isValidSiteId(value) {
  if (typeof value !== 'string' || !value || /\s/.test(value)) {
    return false;
  }
  return value === 'auto' || UUID_RE.test(value) || TRK_RE.test(value) || WPK_RE.test(value);
}

export function normalizeHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  var trimmed = rawUrl.trim();
  if (!trimmed || /\s/.test(trimmed) || !/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  if (typeof URL === 'function') {
    try {
      var parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      if (parsed.username || parsed.password || parsed.search || parsed.hash) return null;
      var cleanPath = parsed.pathname.replace(/\/+$/, '');
      if (cleanPath && !SAFE_PATH_RE.test(cleanPath)) return null;
      return parsed.origin.toLowerCase() + cleanPath;
    } catch (_err) {
      return null;
    }
  }

  var match = trimmed.match(FALLBACK_URL_RE);
  if (!match) return null;
  var pathPart = (match[2] || '').replace(/\/+$/, '');
  return match[1].toLowerCase() + pathPart;
}

export function resolveEventsEndpoint(rawApiOrBase) {
  var normalized = normalizeHttpUrl(rawApiOrBase) || DEFAULT_API_BASE_URL;

  if (/\/track\/events$/i.test(normalized)) {
    return normalized;
  }
  if (/\/api(?:\/v1)?\/track\/[^/]+$/i.test(normalized)) {
    return normalized;
  }
  if (/\/api\/track$/i.test(normalized)) {
    return normalized + '/events';
  }
  if (/\/api\/v1$/i.test(normalized)) {
    return normalized + '/track/events';
  }

  // Origin-only or custom prefix
  if (/^https?:\/\/[^/]+$/i.test(normalized)) {
    return normalized + '/api/v1/track/events';
  }
  return normalized + '/track/events';
}

function isSiteScopedEndpoint(endpoint) {
  return /\/api(?:\/v1)?\/track\/(?!events$|script\.js$|tracker\.js$)[^/]+$/i.test(endpoint);
}

function sanitizeValue(val, ancestors) {
  if (val === null || val === undefined) return val;
  var t = typeof val;
  if (t === 'bigint') return String(val);
  if (t === 'function' || t === 'symbol') return undefined;
  if (t !== 'object') return val;

  for (var i = 0; i < ancestors.length; i++) {
    if (ancestors[i] === val) return '[Circular]';
  }

  ancestors.push(val);
  try {
    if (Array.isArray(val)) {
      var arrOut = [];
      for (var j = 0; j < val.length; j++) {
        var item = sanitizeValue(val[j], ancestors);
        arrOut.push(item === undefined ? null : item);
      }
      return arrOut;
    }
    var objOut = {};
    var keys = Object.keys(val);
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      try {
        var propVal = sanitizeValue(val[key], ancestors);
        if (propVal !== undefined) {
          objOut[key] = propVal;
        }
      } catch (_propErr) {
        objOut[key] = '[Unserializable]';
      }
    }
    return objOut;
  } finally {
    ancestors.pop();
  }
}

function safeJsonStringify(obj) {
  try {
    return JSON.stringify(obj);
  } catch (_err) {
    try {
      return JSON.stringify(sanitizeValue(obj, []));
    } catch (_nestedErr) {
      return null;
    }
  }
}

export function installTracker(win, doc, nav, bootstrapConfig) {
  if (!win) return null;

  var con = (win && win.console) ? win.console : (typeof console !== 'undefined' ? console : null);
  var warnedKeys = {};

  function warn(key, msg) {
    if (key) {
      if (warnedKeys[key]) return;
      warnedKeys[key] = true;
    }
    if (con && typeof con.warn === 'function') {
      try {
        con.warn('[WebPulse] ' + msg);
      } catch (_err) {
        // Ignore console failures
      }
    }
  }

  function safeGetAttr(el, name) {
    if (!el || typeof el.getAttribute !== 'function') return '';
    try {
      var val = el.getAttribute(name);
      return typeof val === 'string' ? val.trim() : '';
    } catch (_err) {
      return '';
    }
  }

  function getHref() {
    try {
      return (win.location && typeof win.location.href === 'string') ? win.location.href : '';
    } catch (_err) {
      return '';
    }
  }

  function getTitle() {
    try {
      return (doc && typeof doc.title === 'string') ? doc.title : '';
    } catch (_err) {
      return '';
    }
  }

  function getReferrer() {
    try {
      return (doc && typeof doc.referrer === 'string') ? doc.referrer : '';
    } catch (_err) {
      return '';
    }
  }

  function getUserAgent() {
    try {
      return (nav && typeof nav.userAgent === 'string') ? nav.userAgent : '';
    } catch (_err) {
      return '';
    }
  }

  function createEventId() {
    try {
      var cryptoObj = (win && win.crypto) ? win.crypto : (typeof crypto !== 'undefined' ? crypto : null);
      if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
        return cryptoObj.randomUUID();
      }
    } catch (_err) {
      // Fall back to deterministic-safe random id
    }
    return 'evt_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
  }

  var currentScript = doc && doc.currentScript ? doc.currentScript : null;
  var rawAttrSite = safeGetAttr(currentScript, 'data-site');
  var rawAttrApi = safeGetAttr(currentScript, 'data-api');
  var rawScriptSrc = '';
  if (currentScript) {
    if (typeof currentScript.src === 'string' && currentScript.src) {
      rawScriptSrc = currentScript.src.trim();
    } else {
      rawScriptSrc = safeGetAttr(currentScript, 'src');
    }
  }

  var bootstrapSite = (bootstrapConfig && typeof bootstrapConfig.trackingId === 'string')
    ? bootstrapConfig.trackingId.trim()
    : '';
  var bootstrapApi = (bootstrapConfig && typeof bootstrapConfig.apiBaseUrl === 'string')
    ? bootstrapConfig.apiBaseUrl.trim()
    : '';

  var scriptPathSite = '';
  var scriptDerivedApi = '';
  if (rawScriptSrc) {
    var normalizedSrc = normalizeHttpUrl(rawScriptSrc.split(/[?#]/)[0]);
    if (normalizedSrc) {
      var origin = normalizedSrc.split('/').slice(0, 3).join('/');
      var isCdn = origin === 'https://' + CDN_HOST || origin === 'http://' + CDN_HOST;
      var isManagedSite = origin === 'https://www.webpulseanalytics.tech' || origin === 'https://webpulseanalytics.tech';
      if (!isCdn && !isManagedSite) scriptDerivedApi = origin + '/api/v1';
      var siteScriptMatch = normalizedSrc.match(/^(https?:\/\/[^/]+.*\/api(?:\/v1)?)\/track\/([^/]+)\/(?:script|tracker)\.js$/i);
      if (siteScriptMatch) {
        if (!isCdn && isValidSiteId(siteScriptMatch[2])) {
          scriptPathSite = siteScriptMatch[2];
        }
        if (!isCdn) {
          scriptDerivedApi = siteScriptMatch[1];
        }
      } else {
        var genericScriptMatch = normalizedSrc.match(/^(https?:\/\/[^/]+.*\/api(?:\/v1)?)\/track\/(?:script|tracker)\.js$/i);
        if (genericScriptMatch && !isCdn) {
          scriptDerivedApi = genericScriptMatch[1];
        }
      }
    }
  }

  var resolvedSite = '';
  if (bootstrapSite) {
    if (isValidSiteId(bootstrapSite)) {
      resolvedSite = bootstrapSite;
    } else {
      warn('invalid_bootstrap_site', 'Ignored invalid server-configured tracking ID.');
    }
  }
  if (!resolvedSite && rawAttrSite) {
    if (isValidSiteId(rawAttrSite)) {
      resolvedSite = rawAttrSite;
    } else {
      warn('invalid_data_site', 'Ignored invalid data-site tracking ID.');
    }
  }
  if (!resolvedSite && scriptPathSite) {
    resolvedSite = scriptPathSite;
  }

  var resolvedBaseApi = normalizeHttpUrl(bootstrapApi) || scriptDerivedApi || DEFAULT_API_BASE_URL;
  if (rawAttrApi) {
    var validAttrApi = normalizeHttpUrl(rawAttrApi);
    if (validAttrApi) {
      resolvedBaseApi = validAttrApi;
    } else {
      warn('invalid_data_api', 'Ignored invalid data-api URL; using default collector.');
    }
  }

  // Prevent double initialization & duplicate monkey-patching if script tag loads twice
  if (win.tracker && win.tracker.__webpulseInitialized === true) {
    if (resolvedSite && typeof win.tracker === 'function') {
      var prevState = win.tracker.__webpulseState;
      if (!prevState || !prevState.getSiteId()) {
        win.tracker('init', resolvedSite);
        win.tracker('track', 'page_view');
      }
    }
    return win.tracker;
  }

  var priorQueue = [];
  if (typeof win.tracker === 'function' && win.tracker.q && typeof win.tracker.q.length === 'number') {
    try {
      priorQueue = Array.prototype.slice.call(win.tracker.q);
    } catch (_err) {
      priorQueue = [];
    }
  }

  var apiKey = resolvedSite;
  var endpoint = resolveEventsEndpoint(resolvedBaseApi);
  var isUnloading = false;
  var sendDepth = 0;
  var lastPageViewKey = '';
  var lastPageViewAt = 0;
  var seenEventIds = [];
  var seenEventMap = Object.create(null);

  function rememberEventId(eventId) {
    if (!eventId) return false;
    if (seenEventMap[eventId]) return true;
    seenEventMap[eventId] = true;
    seenEventIds.push(eventId);
    if (seenEventIds.length > MAX_SEEN_EVENT_IDS) {
      var oldest = seenEventIds.shift();
      if (oldest) delete seenEventMap[oldest];
    }
    return false;
  }

  function sendWithBeacon(url, bodyText) {
    if (!nav || typeof nav.sendBeacon !== 'function') {
      return false;
    }
    var BlobCtor = (win && typeof win.Blob === 'function')
      ? win.Blob
      : (typeof Blob === 'function' ? Blob : null);

    if (BlobCtor) {
      try {
        var blob = new BlobCtor([bodyText], { type: 'application/json' });
        if (nav.sendBeacon(url, blob)) {
          return true;
        }
      } catch (_blobErr) {
        // Fall back to text/plain string payload below
      }
    }

    try {
      return Boolean(nav.sendBeacon(url, bodyText));
    } catch (_strErr) {
      return false;
    }
  }

  // Keep retries in memory only and preserve the original event ID.
  var pendingRetries = 0;
  var offlineEvents = [];
  var deliveryEnabled = true;
  var deliveryGeneration = 0;

  function flushOffline() {
    if (!deliveryEnabled || isUnloading || (nav && nav.onLine === false)) return;
    var queued = offlineEvents;
    offlineEvents = [];
    queued.forEach(function (item) {
      if (item.expires > Date.now()) dispatchTransport(item.url, item.body, item.site, item.attempt);
    });
  }
  function retryHttp(res, targetUrl, bodyText, siteId, attempt) {
    if (isUnloading || attempt >= 2 || pendingRetries >= 20 ||
        !win || typeof win.setTimeout !== 'function' ||
        [408, 429, 500, 502, 503, 504].indexOf(res.status) < 0) return;
    var delay = 1000 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
    var header = res.headers && res.headers.get && res.headers.get('Retry-After');
    if (header) {
      var wait = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
      if (wait > 60000) return;
      if (wait > delay) delay = wait;
    }
    var generation = deliveryGeneration;
    pendingRetries++;
    win.setTimeout(function () {
      pendingRetries--;
      if (!isUnloading && generation === deliveryGeneration) dispatchTransport(targetUrl, bodyText, siteId, attempt + 1);
    }, delay);
  }

  function dispatchTransport(targetUrl, bodyText, siteId, attempt) {
    if (!deliveryEnabled) return false;
    var generation = deliveryGeneration;
    if (nav && nav.onLine === false && !isUnloading) {
      if (offlineEvents.length >= 20) offlineEvents.shift();
      offlineEvents.push({ url: targetUrl, body: bodyText, site: siteId, attempt: attempt, expires: Date.now() + 60000 });
      return true;
    }
    var fetchFn = (win && typeof win.fetch === 'function')
      ? win.fetch
      : (typeof fetch === 'function' ? fetch : null);

    if (isUnloading) {
      if (sendWithBeacon(targetUrl, bodyText)) {
        return true;
      }
    }

    if (fetchFn) {
      try {
        var reqPromise = fetchFn(targetUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': siteId,
          },
          body: bodyText,
          keepalive: true,
        });

        if (reqPromise && typeof reqPromise.then === 'function') {
          reqPromise.then(
            function (res) {
              if (generation !== deliveryGeneration) return;
              if (res && res.ok === false) {
                retryHttp(res, targetUrl, bodyText, siteId, attempt || 0);
                warn('http_' + res.status, 'Tracking request failed with status: ' + res.status);
              }
            },
            function (err) {
              if (generation !== deliveryGeneration) return;
              if (!sendWithBeacon(targetUrl, bodyText)) {
                warn('fetch_reject', 'Tracking request error: ' + (err && err.message ? err.message : String(err || 'network error')));
              }
            }
          );
        }
        return true;
      } catch (syncErr) {
        if (!sendWithBeacon(targetUrl, bodyText)) {
          warn('fetch_throw', 'Tracking request error: ' + (syncErr && syncErr.message ? syncErr.message : String(syncErr || 'network error')));
          return false;
        }
        return true;
      }
    }

    return sendWithBeacon(targetUrl, bodyText);
  }

  function sendEvent(eventName, data, urlOverride) {
    if (sendDepth > 0) {
      return false;
    }
    if (!deliveryEnabled) return false;
    if (!apiKey) {
      warn('uninitialized_track', "tracker('track', ...) called before site ID initialization.");
      return false;
    }

    sendDepth += 1;
    try {
      var meta = (data && typeof data === 'object' && !Array.isArray(data)) ? data : {};
      var normalizedEvent = (typeof eventName === 'string' && eventName.trim()) ? eventName.trim() : 'page_view';
      var isPageView = normalizedEvent === 'page_view' || normalizedEvent === 'pageview';
      var currentUrl = urlOverride || (typeof meta.url === 'string' && meta.url) || getHref();

      if (isPageView) {
        var now = Date.now();
        var pvKey = apiKey + '|' + currentUrl;
        if (lastPageViewKey === pvKey && (now - lastPageViewAt) < DEDUPE_WINDOW_MS) {
          return false;
        }
        lastPageViewKey = pvKey;
        lastPageViewAt = now;
      }

      if (typeof meta.event_id === 'string' && meta.event_id) {
        if (rememberEventId(meta.event_id)) {
          return false;
        }
      }

      var eventId = (typeof meta.event_id === 'string' && meta.event_id) ? meta.event_id : createEventId();
      if (!(typeof meta.event_id === 'string' && meta.event_id)) {
        rememberEventId(eventId);
      }

      var payload = Object.assign(
        {
          event: normalizedEvent,
          type: isPageView ? 'pageview' : 'event',
          tracking_id: apiKey,
          event_id: eventId,
          url: currentUrl,
          title: getTitle(),
          referrer: getReferrer(),
          userAgent: getUserAgent(),
          timestamp: Date.now(),
        },
        meta
      );

      // Protect authoritative protocol fields from accidental override in meta
      payload.event = normalizedEvent;
      payload.type = isPageView ? 'pageview' : 'event';
      payload.tracking_id = apiKey;
      payload.event_id = eventId;
      if (isSiteScopedEndpoint(endpoint) && !payload.pageUrl) {
        payload.pageUrl = payload.url;
      }

      var bodyText = safeJsonStringify(payload);
      if (!bodyText) {
        warn('serialize_fail', 'Unable to serialize tracking payload.');
        return false;
      }

      return dispatchTransport(endpoint, bodyText, apiKey);
    } catch (_err) {
      return false;
    } finally {
      sendDepth -= 1;
    }
  }

  function handleCall(action) {
    try {
      var args = Array.prototype.slice.call(arguments, 1);
      if (action === 'consent') {
        if (typeof args[0] !== 'boolean') return false;
        deliveryEnabled = args[0];
        if (!deliveryEnabled) {
          deliveryGeneration++;
          offlineEvents = [];
        }
        return true;
      }
      if (action === 'init') {
        var rawId = typeof args[0] === 'string' ? args[0].trim() : '';
        if (!isValidSiteId(rawId)) {
          warn('invalid_init_site', 'Rejected invalid tracking ID passed to init.');
          return false;
        }
        apiKey = rawId;
        var opts = args[1];
        if (opts && typeof opts === 'object') {
          var customEndpoint = opts.endpoint || opts.apiBaseUrl;
          if (typeof customEndpoint === 'string' && customEndpoint.trim()) {
            var validCustom = normalizeHttpUrl(customEndpoint);
            if (validCustom) {
              endpoint = resolveEventsEndpoint(validCustom);
            } else {
              warn('invalid_init_api', 'Ignored invalid endpoint/apiBaseUrl passed to init.');
            }
          }
        }
        return true;
      }

      if (action === 'track') {
        return sendEvent(args[0], args[1] || {}, args[2]);
      }

      return false;
    } catch (_err) {
      return false;
    }
  }

  function trackerFn() {
    return handleCall.apply(null, arguments);
  }

  trackerFn.version = TRACKER_SDK_VERSION;
  trackerFn.__webpulseInitialized = true;
  trackerFn.__webpulseState = {
    getSiteId: function () {
      return apiKey;
    },
    getEndpoint: function () {
      return endpoint;
    },
  };

  win.tracker = trackerFn;

  // Replay pre-initialization queue (supports both Array items and Arguments objects)
  for (var i = 0; i < priorQueue.length; i++) {
    var item = priorQueue[i];
    if (item && typeof item.length === 'number') {
      handleCall.apply(null, item);
    }
  }

  // Auto-track initial page view when configured via URL path or data-site attribute
  if (apiKey && (Boolean(bootstrapSite) || Boolean(rawAttrSite) || Boolean(scriptPathSite))) {
    handleCall('track', 'page_view');
  }

  // Install SPA navigation hooks once
  function attachSpaNavigation() {
    var lastKnownHref = getHref();

    function handleHistoryChange(origFn, ctx, args) {
      var realBefore = getHref();
      var prevHref = realBefore || lastKnownHref;
      var ret = origFn.apply(ctx, args);
      var realAfter = getHref();
      var nextHref = realAfter;
      if (realAfter === realBefore && args.length >= 3 && typeof args[2] === 'string' && args[2]) {
        try {
          if (typeof URL === 'function') {
            nextHref = new URL(args[2], prevHref || 'http://localhost').href;
          } else if (/^https?:\/\//i.test(args[2])) {
            nextHref = args[2];
          } else if (args[2].charAt(0) === '/' && prevHref) {
            var originMatch = prevHref.match(/^https?:\/\/[^/]+/i);
            if (originMatch) nextHref = originMatch[0] + args[2];
          }
        } catch (_err) {
          // Keep nextHref
        }
      }
      if (realAfter !== realBefore) {
        lastKnownHref = realAfter;
      } else if (nextHref && nextHref !== lastKnownHref) {
        prevHref = lastKnownHref;
        lastKnownHref = nextHref;
      }
      if (apiKey && nextHref && nextHref !== prevHref) {
        sendEvent('page_view', {}, nextHref);
      }
      return ret;
    }

    try {
      var hist = win.history;
      if (hist) {
        if (typeof hist.pushState === 'function' && !hist.pushState.__webpulsePatched) {
          var origPushState = hist.pushState;
          var wrappedPushState = function () {
            return handleHistoryChange(origPushState, this, arguments);
          };
          wrappedPushState.__webpulsePatched = true;
          hist.pushState = wrappedPushState;
        }

        if (typeof hist.replaceState === 'function' && !hist.replaceState.__webpulsePatched) {
          var origReplaceState = hist.replaceState;
          var wrappedReplaceState = function () {
            return handleHistoryChange(origReplaceState, this, arguments);
          };
          wrappedReplaceState.__webpulsePatched = true;
          hist.replaceState = wrappedReplaceState;
        }
      }
    } catch (_err) {
      // Ignore non-configurable history environments
    }

    if (typeof win.addEventListener === 'function') {
      try {
        win.addEventListener('popstate', function () {
          var current = getHref();
          if (current) lastKnownHref = current;
          if (apiKey) {
            sendEvent('page_view', {});
          }
        });

        var markUnloading = function () {
          isUnloading = true;
        };
        win.addEventListener('online', flushOffline);
        win.addEventListener('pageshow', function () { isUnloading = false; flushOffline(); });
        win.addEventListener('pagehide', markUnloading);
        win.addEventListener('beforeunload', markUnloading);
      } catch (_err) {
        // Ignore listener errors
      }
    }
  }

  attachSpaNavigation();
  return trackerFn;
}
