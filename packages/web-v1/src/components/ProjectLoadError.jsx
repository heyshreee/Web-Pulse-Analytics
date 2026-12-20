import { useEffect, useState } from 'react';

export default function ProjectLoadError({ error, onRetry }) {
  const [now, setNow] = useState(Date.now);
  const remaining = Math.ceil(((error.retryAt || 0) - now) / 1000);
  useEffect(() => {
    if (!error.retryAt || error.retryAt <= Date.now()) {
      setNow(Date.now());
      return;
    }
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= error.retryAt) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [error.retryAt]);

  return (
    <div className="wp-panel p-4 text-sm text-ink-muted">
      <p role="status">{error.status === 429
        ? 'Request limit reached. Please try again shortly.'
        : 'Unable to load project data. Please try again.'}</p>
      <button className="mt-2 underline disabled:opacity-60" disabled={remaining > 0} onClick={onRetry}>
        {remaining > 0 ? 'Retry in ' + remaining + 's' : 'Retry'}
      </button>
    </div>
  );
}
