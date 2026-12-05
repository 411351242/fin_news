import fs from 'node:fs';
import path from 'node:path';
import { syncExchangeNotices } from '../server/exchanges.ts';
import { scrapeSource } from '../server/scraper.ts';
import { DEFAULT_SOURCES } from '../server/sources.ts';
import type {
  ExchangeNotice,
  NewsArticle,
  NewsSource,
  StaticExchangesSnapshot,
  StaticNewsSnapshot,
} from '../src/types/finpulse.ts';

const DATA_DIR = path.resolve(process.cwd(), 'public/data');
const NEWS_PATH = path.join(DATA_DIR, 'news.json');
const EXCHANGES_PATH = path.join(DATA_DIR, 'exchanges.json');

const MAX_ARTICLES_PER_SOURCE = 15;
const MAX_TOTAL_ARTICLES = 180;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomDelayMs(minMs = 900, maxMs = 1800): number {
  return Math.floor(minMs + Math.random() * (maxMs - minMs));
}

function sanitizeArticleForStaticSnapshot(article: NewsArticle): NewsArticle {
  return {
    id: String(article.id).trim(),
    title: String(article.title).trim(),
    summary: String(article.summary).trim().slice(0, 220),
    url: String(article.url).trim(),
    imageUrl: article.imageUrl ? String(article.imageUrl).trim() : null,
    sourceId: String(article.sourceId).trim(),
    sourceName: String(article.sourceName).trim(),
    sourceCategory: String(article.sourceCategory).trim(),
    publishedAt: Number(article.publishedAt),
    fetchedAt: Number(article.fetchedAt),
    isRead: false,
    isBookmarked: false,
    cacheLaunchGen: 1,
  };
}

function validateNewsSnapshot(snapshot: StaticNewsSnapshot): void {
  if (!Array.isArray(snapshot.articles) || snapshot.articles.length === 0) {
    throw new Error('Schema validation failed: articles array is empty');
  }
  for (const a of snapshot.articles) {
    if (
      !a.id ||
      !a.title ||
      !a.url ||
      (!a.url.startsWith('http://') && !a.url.startsWith('https://')) ||
      !a.sourceId ||
      !Number.isFinite(a.publishedAt)
    ) {
      throw new Error(`Schema validation failed for article: ${a.id || 'unknown'}`);
    }
  }
}

function validateExchangeNotice(notice: ExchangeNotice): boolean {
  return Boolean(
    notice.id &&
      notice.title &&
      notice.exchangeCode &&
      notice.marketRegion &&
      notice.url &&
      Number.isFinite(notice.publishedAt),
  );
}

function newsFingerprint(snapshot: StaticNewsSnapshot): string {
  const normalizedArticles = snapshot.articles
    .map((a) => ({
      id: a.id,
      title: a.title,
      summary: a.summary,
      url: a.url,
      publishedAt: a.publishedAt,
    }))
    .sort((x, y) => x.id.localeCompare(y.id));
  return JSON.stringify(normalizedArticles);
}

function exchangesFingerprint(snapshot: StaticExchangesSnapshot): string {
  const normalizedNotices = snapshot.notices
    .map((n) => ({
      id: n.id,
      title: n.title,
      detail: n.detail,
      exchangeDateKey: n.exchangeDateKey,
    }))
    .sort((x, y) => x.id.localeCompare(y.id));
  return JSON.stringify(normalizedNotices);
}

function readExistingJson<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return null;
  }
}

async function run() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const startedAt = Date.now();
  const enabledSources = DEFAULT_SOURCES.filter((s) => s.isEnabled);

  const updatedSources: NewsSource[] = DEFAULT_SOURCES.map((s) => ({ ...s }));
  const allArticles: NewsArticle[] = [];

  for (let i = 0; i < enabledSources.length; i++) {
    const src = enabledSources[i];
    if (i > 0) {
      await sleep(randomDelayMs(800, 1600));
    }

    let result = await scrapeSource(src, MAX_ARTICLES_PER_SOURCE);
    // Retry once on transient failure with backoff
    if (result.error && result.articles.length === 0) {
      await sleep(1500);
      result = await scrapeSource(src, MAX_ARTICLES_PER_SOURCE);
    }

    const idx = updatedSources.findIndex((item) => item.id === src.id);
    if (idx >= 0) {
      updatedSources[idx] = {
        ...updatedSources[idx],
        lastCrawledAt: Date.now(),
        lastArticleCount: result.articles.length,
        lastError: result.error,
      };
    }

    for (const art of result.articles) {
      allArticles.push(sanitizeArticleForStaticSnapshot(art));
    }
  }

  // Deduplicate by ID and keep latest MAX_TOTAL_ARTICLES
  const dedupMap = new Map<string, NewsArticle>();
  for (const article of allArticles) {
    if (!dedupMap.has(article.id)) {
      dedupMap.set(article.id, article);
    }
  }

  const finalArticles = Array.from(dedupMap.values())
    .sort((a, b) => b.publishedAt - a.publishedAt)
    .slice(0, MAX_TOTAL_ARTICLES);

  const nextNewsSnapshot: StaticNewsSnapshot = {
    updated_at: startedAt,
    updated_at_iso: new Date(startedAt).toISOString(),
    total_articles: finalArticles.length,
    sources: updatedSources,
    articles: finalArticles,
  };

  validateNewsSnapshot(nextNewsSnapshot);

  const existingNews = readExistingJson<StaticNewsSnapshot>(NEWS_PATH);
  if (!existingNews || newsFingerprint(existingNews) !== newsFingerprint(nextNewsSnapshot)) {
    fs.writeFileSync(NEWS_PATH, JSON.stringify(nextNewsSnapshot), 'utf8');
    console.log(`Updated news.json with ${finalArticles.length} articles.`);
  } else {
    console.log('No substantive changes in news articles; skipped writing news.json.');
  }

  // Scrape exchanges
  try {
    const exchangeSync = await syncExchangeNotices();
    const validNotices = exchangeSync.notices.filter(validateExchangeNotice);
    const nextExchangeSnapshot: StaticExchangesSnapshot = {
      updated_at: exchangeSync.syncedAt,
      updated_at_iso: new Date(exchangeSync.syncedAt).toISOString(),
      notices: validNotices,
      statuses: exchangeSync.statuses,
    };

    if (validNotices.length > 0) {
      const existingEx = readExistingJson<StaticExchangesSnapshot>(EXCHANGES_PATH);
      if (
        !existingEx ||
        exchangesFingerprint(existingEx) !== exchangesFingerprint(nextExchangeSnapshot)
      ) {
        fs.writeFileSync(EXCHANGES_PATH, JSON.stringify(nextExchangeSnapshot), 'utf8');
        console.log(`Updated exchanges.json with ${validNotices.length} notices.`);
      } else {
        console.log('No substantive changes in exchange notices; skipped writing exchanges.json.');
      }
    } else {
      console.warn('Exchange sync returned 0 notices; keeping previous exchanges.json if present.');
    }
  } catch (err) {
    console.warn(
      'Exchange sync failed; keeping previous exchanges.json if present:',
      err instanceof Error ? err.message : err,
    );
  }
}

run().catch((err) => {
  console.error('Static scrape failed (preserving previous valid snapshots):', err);
  process.exit(1);
});
