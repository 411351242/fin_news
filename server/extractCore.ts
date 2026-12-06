import * as cheerio from 'cheerio';

export const MOBILE_ARTICLE_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8',
};

export function resolveHttpUrl(candidate: string | undefined | null, baseUrl: string): string | null {
  if (!candidate) return null;
  const trimmed = candidate.trim();
  if (!trimmed) return null;
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
      return resolved.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function parseIpv4Octets(hostname: string): [number, number, number, number] | null {
  const parts = hostname.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return [nums[0], nums[1], nums[2], nums[3]];
}

export function isPrivateOrReservedIpLiteral(rawHost: string): boolean {
  const normalized = rawHost.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!normalized) return true;

  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice(7);
    if (parseIpv4Octets(mapped)) {
      return isPrivateOrReservedIpLiteral(mapped);
    }
    const hexPair = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
    if (hexPair) {
      const hi = Number.parseInt(hexPair[1], 16);
      const lo = Number.parseInt(hexPair[2], 16);
      const dotted = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isPrivateOrReservedIpLiteral(dotted);
    }
    return true;
  }

  const ipv4 = parseIpv4Octets(normalized);
  if (ipv4) {
    const [a, b] = ipv4;
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  if (normalized.includes(':')) {
    const withoutZone = normalized.split('%')[0];
    if (withoutZone === '::1' || withoutZone === '::') return true;
    if (withoutZone.startsWith('fc') || withoutZone.startsWith('fd')) return true;
    if (/^fe[89ab]/i.test(withoutZone)) return true;
    return false;
  }

  return false;
}

export function validateExternalHttpUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('無效的網址');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('僅支援 HTTP 與 HTTPS 協定');
  }

  if (parsed.username || parsed.password) {
    throw new Error('網址不可包含驗證資訊');
  }

  const hostname = parsed.hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    !hostname.includes('.')
  ) {
    throw new Error('不允許存取內部或本機位址');
  }

  if (isPrivateOrReservedIpLiteral(hostname)) {
    throw new Error('不允許存取私有網路位址');
  }

  return parsed;
}

export function extractArticleFromHtml(
  html: string,
  finalUrl: string,
): { fullText: string | null; imageUrl: string | null; error?: string } {
  const $ = cheerio.load(html);

  const ogImage = $('meta[property="og:image"]').attr('content');
  const imageUrl = resolveHttpUrl(ogImage, finalUrl);
  const metaDesc = $('meta[name="description"]').attr('content')?.trim() || '';

  $(
    'script, style, nav, header, footer, aside, form, noscript, iframe, .ad, .ads, .advertisement, .social-share, .related-news, .breadcrumb',
  ).remove();

  const selectors = [
    'article',
    '[itemprop="articleBody"]',
    '.caas-body',
    '.article-content, .article-body, #article_body, .post-content, .entry-content',
    'main',
    'body',
  ];

  let container: ReturnType<typeof $> = $('body').first();
  for (const selector of selectors) {
    const matched = $(selector).first();
    if (matched.length > 0) {
      container = matched;
      break;
    }
  }

  const seen = new Set<string>();
  const paragraphs: string[] = [];

  container.find('p').each((_, el) => {
    const text = $(el).text().replace(/\s+/g, ' ').trim();
    if (text.length < 16) return;
    const lower = text.toLowerCase();
    if (lower.includes('訂閱') || lower.includes('cookie')) return;
    if (seen.has(text)) return;
    seen.add(text);
    paragraphs.push(text);
  });

  let fullText = paragraphs.join('\n\n').trim();
  if (!fullText && metaDesc) {
    fullText = metaDesc;
  }

  if (!fullText) {
    return {
      fullText: null,
      imageUrl,
      error: '無法載入全文，請點選下方「開啟原文」閱讀',
    };
  }

  return { fullText, imageUrl };
}
