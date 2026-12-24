import { documentationUrl } from '@webpulse/utilities';
/**
 * Canonical marketing navigation links, shared by the marketing header.
 * Keep ordering in sync with the footer's product column.
 */
export const MARKETING_LINKS = [
  { to: '/features', label: 'Product' },
  { to: documentationUrl(), label: 'Docs' },
  { to: '/pricing', label: 'Pricing' },
  { to: 'https://github.com/heyshreee/Web-Pulse-Analytics/blob/main/CHANGELOG.md', label: 'Changelog' },
];
