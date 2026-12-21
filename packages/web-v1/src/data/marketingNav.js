import { documentationUrl } from '@webpulse/utilities';
/**
 * Canonical marketing navigation links, shared by the marketing header.
 * Keep ordering in sync with the footer's product column.
 */
export const MARKETING_LINKS = [
  { to: '/features', label: 'Features' },
  { to: '/integrations', label: 'Integrations' },
  { to: documentationUrl(), label: 'Docs' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/blog', label: 'Blog' },
];
