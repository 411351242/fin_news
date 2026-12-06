import dns from 'node:dns/promises';
import net from 'node:net';

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return 0;
  }
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

function inIpv4Cidr(ip: string, cidrBase: string, prefixLen: number): boolean {
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(cidrBase) & mask);
}

export function isBlockedIpAddress(ip: string): boolean {
  const normalized = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!normalized) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1 or ::ffff:7f00:1
  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice(7);
    if (net.isIPv4(mapped)) {
      return isBlockedIpAddress(mapped);
    }
    const hexPair = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
    if (hexPair) {
      const hi = Number.parseInt(hexPair[1], 16);
      const lo = Number.parseInt(hexPair[2], 16);
      const dotted = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isBlockedIpAddress(dotted);
    }
    return true;
  }

  if (net.isIPv4(normalized)) {
    return (
      inIpv4Cidr(normalized, '127.0.0.0', 8) ||
      inIpv4Cidr(normalized, '10.0.0.0', 8) ||
      inIpv4Cidr(normalized, '172.16.0.0', 12) ||
      inIpv4Cidr(normalized, '192.168.0.0', 16) ||
      inIpv4Cidr(normalized, '169.254.0.0', 16) ||
      inIpv4Cidr(normalized, '100.64.0.0', 10) ||
      inIpv4Cidr(normalized, '0.0.0.0', 8)
    );
  }

  if (net.isIPv6(normalized)) {
    const withoutZone = normalized.split('%')[0];
    if (withoutZone === '::1' || withoutZone === '::') {
      return true;
    }
    // fc00::/7 => first hex byte 0xfc or 0xfd
    if (withoutZone.startsWith('fc') || withoutZone.startsWith('fd')) {
      return true;
    }
    // fe80::/10 => fe8*, fe9*, fea*, feb*
    if (/^fe[89ab]/i.test(withoutZone)) {
      return true;
    }
    return false;
  }

  return true;
}

export async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('無效的網址');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('僅支援 HTTP 與 HTTPS 協定');
  }

  const hostname = parsed.hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('不允許存取內部或本機位址');
  }

  if (net.isIP(hostname)) {
    if (isBlockedIpAddress(hostname)) {
      throw new Error('不允許存取私有網路位址');
    }
    return parsed;
  }

  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records || records.length === 0) {
      throw new Error('無法解析目標網域');
    }
    for (const rec of records) {
      if (isBlockedIpAddress(rec.address)) {
        throw new Error('目標網域解析至受保護的內部網段');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('內部')) {
      throw err;
    }
    throw new Error('無法連線或解析目標網域');
  }

  return parsed;
}
