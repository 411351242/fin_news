import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
import { fetch as undiciFetch, type Response as UndiciResponse } from 'undici';
import type { CrawlSourceResult, NewsArticle, NewsSource } from '../src/types/finpulse.ts';
import { buildCandidateUrls } from './sources.ts';
import { assertSafeExternalUrl } from './ssrf.ts';

const FEED_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/rss+xml, application/xml, text/xml, application/json, text/html;q=0.9, */*;q=0.8',
  'Accept-Language': 'zh-TW,zh;q=0.9,en-US;q=0.8,en;q=0.7',
  'Cache-Control': 'no-cache',
};

const MOBILE_ARTICLE_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8',
};

export function deterministicId(input: string): string {
  return crypto.createHash('sha256').update(input.trim()).digest('hex').slice(0, 24);
}

export function clampMaxArticles(maxArticles: number): number {
  const n = Math.floor(Number(maxArticles) || 5);
  return Math.max(5, Math.min(500, n));
}

export function cleanSnippet(rawHtml: string, maxLen = 220): string {
  if (!rawHtml) return '';
  const $ = cheerio.load(`<div>${rawHtml}</div>`);
  const text = $('div').text().replace(/\s+/g, ' ').trim();
  if (text.length > maxLen) {
    return `${text.slice(0, maxLen - 3)}…`;
  }
  return text;
}

function stripInlineTags(raw: string): string {
  if (!raw) return '';
  const $ = cheerio.load(`<div>${raw}</div>`);
  return $('div').text().replace(/\s+/g, ' ').trim();
}

function resolveHttpUrl(candidate: string | undefined | null, baseUrl: string): string | null {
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

export function parseDate(raw: string | undefined | null, fetchedAt: number): number {
  if (!raw) return fetchedAt;
  const s = raw.trim();
  if (!s) return fetchedAt;

  // Handle yyyy-MM-dd HH:mm:ss or yyyy/MM/dd HH:mm:ss or yyyy-MM-dd (explicitly UTC)
  const plainMatch = s.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/,
  );
  if (plainMatch) {
    const year = Number(plainMatch[1]);
    const month = Number(plainMatch[2]) - 1;
    const day = Number(plainMatch[3]);
    const hour = Number(plainMatch[4] ?? '0');
    const minute = Number(plainMatch[5] ?? '0');
    const second = Number(plainMatch[6] ?? '0');
    const ms = Date.UTC(year, month, day, hour, minute, second);
    return Number.isNaN(ms) ? fetchedAt : ms;
  }

  // RFC 822 / RFC 2822 / ISO 8601
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    return parsed;
  }

  return fetchedAt;
}

async function safeFetchFollowingRedirects(
  rawUrl: string,
  headers: Record<string, string>,
  timeoutMs = 20_000,
): Promise<{ response: UndiciResponse; finalUrl: string }> {
  const signal = AbortSignal.timeout(timeoutMs);
  let currentUrl = (await assertSafeExternalUrl(rawUrl)).toString();

  for (let hop = 0; hop < 6; hop++) {
    const res = await undiciFetch(currentUrl, {
      method: 'GET',
      headers,
      redirect: 'manual',
      signal,
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        return { response: res, finalUrl: currentUrl };
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = (await assertSafeExternalUrl(nextUrl)).toString();
      continue;
    }

    return { response: res, finalUrl: currentUrl };
  }

  throw new Error('重新導向次數過多');
}

function parseAnueJson(
  raw: string,
  source: NewsSource,
  limit: number,
  fetchedAt: number,
): NewsArticle[] {
  let root: {
    items?: {
      data?: Array<{
        newsId?: number;
        title?: string;
        summary?: string;
        content?: string;
        publishAt?: number;
        coverSrc?: { m?: { src?: string }; s?: { src?: string } };
      }>;
    };
  };
  try {
    root = JSON.parse(raw);
  } catch {
    return [];
  }

  const list = root?.items?.data;
  if (!Array.isArray(list)) return [];

  const articles: NewsArticle[] = [];
  for (const item of list) {
    if (articles.length >= limit) break;
    const newsId = Number(item?.newsId ?? 0);
    const title = stripInlineTags(item?.title ?? '');
    if (!newsId || !title) continue;

    const url = `https://news.cnyes.com/news/id/${newsId}`;
    const rawSnippet = item?.summary || item?.content || '';
    const cleaned = cleanSnippet(rawSnippet, 220);
    const summary = cleaned || title;
    const publishAtSec = Number(item?.publishAt ?? 0);
    const publishedAt = publishAtSec > 0 ? publishAtSec * 1000 : fetchedAt;
    const coverM = item?.coverSrc?.m?.src?.trim();
    const coverS = item?.coverSrc?.s?.src?.trim();
    const imageUrl = resolveHttpUrl(coverM || coverS || null, source.siteUrl);

    articles.push({
      id: deterministicId(url),
      title,
      summary,
      url,
      imageUrl,
      sourceId: source.id,
      sourceName: source.name,
      sourceCategory: source.category,
      publishedAt,
      fetchedAt,
      isRead: false,
      isBookmarked: false,
      cacheLaunchGen: 1,
    });
  }

  return articles;
}

function extractFirstImgFromHtml(html: string, baseUrl: string): string | null {
  if (!html) return null;
  const $ = cheerio.load(html);
  const img = $('img').first();
  if (!img.length) return null;
  const src = img.attr('src') || img.attr('data-src');
  return resolveHttpUrl(src, baseUrl);
}

function parseXmlFeed(
  xml: string,
  source: NewsSource,
  limit: number,
  fetchedAt: number,
): NewsArticle[] {
  const $ = cheerio.load(xml, { xmlMode: true });
  const articles: NewsArticle[] = [];
  const items = $('item');

  if (items.length > 0) {
    items.each((_, el) => {
      if (articles.length >= limit) return false;
      const node = $(el);
      const title = stripInlineTags(node.find('title').first().text());
      const rawLink =
        node.find('link').first().text().trim() ||
        node.find('link').first().attr('href')?.trim() ||
        node.find('guid').first().text().trim();
      const url = resolveHttpUrl(rawLink, source.siteUrl);
      if (!title || !url) return;

      const rawDesc =
        node.find('content\\:encoded').first().text() ||
        node.find('description').first().text() ||
        '';
      const summary = cleanSnippet(rawDesc, 220) || title;

      const pubRaw =
        node.find('pubDate').first().text() ||
        node.find('dc\\:date').first().text() ||
        node.find('date').first().text();
      const publishedAt = parseDate(pubRaw, fetchedAt);

      const mediaContentUrl = node.find('media\\:content').first().attr('url');
      const mediaThumbUrl = node.find('media\\:thumbnail').first().attr('url');
      const enclosure = node.find('enclosure').filter((__, enc) => {
        const t = $(enc).attr('type') || '';
        return t.toLowerCase().startsWith('image');
      }).first().attr('url');

      const imageUrl =
        resolveHttpUrl(mediaContentUrl, source.siteUrl) ||
        resolveHttpUrl(mediaThumbUrl, source.siteUrl) ||
        resolveHttpUrl(enclosure, source.siteUrl) ||
        extractFirstImgFromHtml(rawDesc, source.siteUrl);

      articles.push({
        id: deterministicId(url),
        title,
        summary,
        url,
        imageUrl,
        sourceId: source.id,
        sourceName: source.name,
        sourceCategory: source.category,
        publishedAt,
        fetchedAt,
        isRead: false,
        isBookmarked: false,
        cacheLaunchGen: 1,
      });
    });
    return articles;
  }

  // Fallback: Atom <entry>
  const entries = $('entry');
  entries.each((_, el) => {
    if (articles.length >= limit) return false;
    const node = $(el);
    const title = stripInlineTags(node.find('title').first().text());
    const altLink =
      node.find('link[rel="alternate"][href]').first().attr('href') ||
      node.find('link[href]').first().attr('href') ||
      node.find('link').first().text();
    const url = resolveHttpUrl(altLink, source.siteUrl);
    if (!title || !url) return;

    const rawDesc =
      node.find('content').first().text() || node.find('summary').first().text() || '';
    const summary = cleanSnippet(rawDesc, 220) || title;
    const pubRaw =
      node.find('published').first().text() || node.find('updated').first().text();
    const publishedAt = parseDate(pubRaw, fetchedAt);

    const mediaThumbUrl =
      node.find('media\\:content').first().attr('url') ||
      node.find('media\\:thumbnail').first().attr('url');
    const imageUrl =
      resolveHttpUrl(mediaThumbUrl, source.siteUrl) ||
      extractFirstImgFromHtml(rawDesc, source.siteUrl);

    articles.push({
      id: deterministicId(url),
      title,
      summary,
      url,
      imageUrl,
      sourceId: source.id,
      sourceName: source.name,
      sourceCategory: source.category,
      publishedAt,
      fetchedAt,
      isRead: false,
      isBookmarked: false,
      cacheLaunchGen: 1,
    });
  });

  return articles;
}

function parseHtmlFallback(
  html: string,
  source: NewsSource,
  limit: number,
  fetchedAt: number,
): NewsArticle[] {
  const $ = cheerio.load(html);
  const seenUrls = new Set<string>();
  const articles: NewsArticle[] = [];

  const links = $(
    'article a[href], h1 a[href], h2 a[href], h3 a[href], a[href*="/news/"], a[href*="/article/"]',
  );

  links.each((_, el) => {
    if (articles.length >= limit) return false;
    const anchor = $(el);
    const title = anchor.text().replace(/\s+/g, ' ').trim();
    if (title.length < 10) return;

    const url = resolveHttpUrl(anchor.attr('href'), source.siteUrl);
    if (!url || seenUrls.has(url)) return;
    seenUrls.add(url);

    const container = anchor.closest('article, li, div');
    const firstP = container.find('p').first().text();
    const summary = cleanSnippet(firstP, 220) || title;
    const imgEl = container.find('img').first();
    const imageUrl = resolveHttpUrl(
      imgEl.attr('src') || imgEl.attr('data-src'),
      source.siteUrl,
    );

    articles.push({
      id: deterministicId(url),
      title,
      summary,
      url,
      imageUrl,
      sourceId: source.id,
      sourceName: source.name,
      sourceCategory: source.category,
      publishedAt: fetchedAt,
      fetchedAt,
      isRead: false,
      isBookmarked: false,
      cacheLaunchGen: 1,
    });
  });

  return articles;
}

export async function scrapeSource(
  source: NewsSource,
  maxArticles: number,
): Promise<CrawlSourceResult> {
  const limit = clampMaxArticles(maxArticles);
  const candidates = buildCandidateUrls(source);
  let lastErr: string | null = null;

  for (const candidateUrl of candidates) {
    try {
      const { response } = await safeFetchFollowingRedirects(
        candidateUrl,
        FEED_HEADERS,
        20_000,
      );

      if (!response.ok) {
        lastErr = `HTTP ${response.status}`;
        continue;
      }

      const rawBody = await response.text();
      const trimmed = rawBody.replace(/^\uFEFF/, '').trimStart();
      const fetchedAt = Date.now();
      let parsed: NewsArticle[] = [];

      if (trimmed.startsWith('{')) {
        parsed = parseAnueJson(trimmed, source, limit, fetchedAt);
      } else {
        const lowerHead = trimmed.slice(0, 600).toLowerCase();
        if (
          trimmed.startsWith('<') &&
          (lowerHead.includes('<rss') ||
            lowerHead.includes('<feed') ||
            lowerHead.includes('<rdf:rdf') ||
            lowerHead.includes('<?xml'))
        ) {
          parsed = parseXmlFeed(trimmed, source, limit, fetchedAt);
        } else {
          parsed = parseHtmlFallback(trimmed, source, limit, fetchedAt);
        }
      }

      if (parsed.length > 0) {
        return {
          sourceId: source.id,
          sourceName: source.name,
          articles: parsed,
          error: null,
        };
      }

      lastErr = '未解析到有效新聞項目';
    } catch (err) {
      lastErr = err instanceof Error ? err.message : '爬取失敗';
    }
  }

  return {
    sourceId: source.id,
    sourceName: source.name,
    articles: [],
    error: lastErr || '未解析到有效新聞項目',
  };
}

export async function fetchFullArticle(
  rawUrl: string,
): Promise<{ fullText: string | null; imageUrl: string | null; error?: string }> {
  const { response, finalUrl } = await safeFetchFollowingRedirects(
    rawUrl,
    MOBILE_ARTICLE_HEADERS,
    20_000,
  );

  if (response.status === 401 || response.status === 403) {
    return {
      fullText: null,
      imageUrl: null,
      error: '此為訂閱制媒體快訊，請點選下方「瀏覽器開啟原文」閱讀完整報導',
    };
  }

  if (!response.ok) {
    return {
      fullText: null,
      imageUrl: null,
      error: `無法讀取原文 (HTTP ${response.status})`,
    };
  }

  const html = await response.text();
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
      error: '此網站採用動態渲染，請點選「瀏覽器開啟原文」閱讀完整內容。',
    };
  }

  return { fullText, imageUrl };
}
