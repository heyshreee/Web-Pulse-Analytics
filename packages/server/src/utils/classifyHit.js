// Shared by the real collector and the isolated diagnostic sample. No persistence.
export function classifyHit(type, event) {
  const normalizedEvent = typeof event === 'string' ? event.trim() : '';
  const isPageView =
    type === 'pageview' ||
    ['page_view', 'pageview'].includes(normalizedEvent.toLowerCase()) ||
    (!type && !normalizedEvent);
  return {
    normalizedEvent,
    isPageView,
    resolvedType: isPageView ? 'pageview' : 'event',
    resolvedEventName: isPageView ? null : normalizedEvent || 'custom_event',
  };
}
