import { useEffect, useState } from 'react';
import { getApiUrl } from './api';

export function commerceFromMeta(meta) {
  const billing = meta?.cloudMode === true && meta.billingEnabled === true;
  return { billing, promotions: billing && meta.promotionsEnabled === true };
}

export default function useCommerce() {
  const [meta, setMeta] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    fetch(getApiUrl() + '/meta', { signal: controller.signal, cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (!controller.signal.aborted) setMeta(data); })
      .catch(() => { /* Public guidance stays available during outages. */ })
      .finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, []);
  return { ...commerceFromMeta(meta), cloud: meta?.cloudMode === true };
}
