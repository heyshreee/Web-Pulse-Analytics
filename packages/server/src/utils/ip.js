/**
 * Safely extracts the client IP address from the Express request.
 * Prefers `req.ip`, which honors Express's `trust proxy` configuration,
 * rather than blindly trusting user-supplied `x-forwarded-for` headers.
 */
export const getClientIp = (req) => {
  if (!req) return undefined;

  return (
    req.ip ||
    req.socket?.remoteAddress ||
    req.connection?.remoteAddress ||
    req.connection?.socket?.remoteAddress
  );
};

export const anonymizeIp = (ip) => {
  if (!ip || typeof ip !== 'string') return null;
  const trimmed = ip.trim();
  if (!trimmed) return null;

  // Handle IPv4-mapped IPv6 (e.g. ::ffff:192.168.1.42)
  const v4MappedMatch = trimmed.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}$/i);
  if (v4MappedMatch) {
    return `${v4MappedMatch[1]}.0`;
  }

  // Handle IPv4 (zero out last octet)
  const v4Match = trimmed.match(/^(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}$/);
  if (v4Match) {
    return `${v4Match[1]}.0`;
  }

  // Handle IPv6 (keep first 3 hextets /48 prefix)
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':').filter((p, idx, arr) => idx < 3 && (p !== '' || arr.length <= 3));
    return `${parts.slice(0, 3).join(':') || '::'}::`;
  }

  return null;
};

export default { getClientIp, anonymizeIp };
