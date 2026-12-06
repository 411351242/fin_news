import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  ExchangeNotice,
  NewsArticle,
  NewsSource,
  UserPreferences,
} from '../types/finpulse.ts';
import { CLIENT_CATALOG_VERSION, CLIENT_DEFAULT_SOURCES } from './defaultSources.ts';

interface FinPulseDB extends DBSchema {
  news_articles: {
    key: string;
    value: NewsArticle;
  };
  news_sources: {
    key: string;
    value: NewsSource;
  };
  exchange_notices: {
    key: string;
    value: ExchangeNotice;
  };
}

let dbPromise: Promise<IDBPDatabase<FinPulseDB>> | null = null;

export function getDb(): Promise<IDBPDatabase<FinPulseDB>> {
  if (!dbPromise) {
    dbPromise = openDB<FinPulseDB>('finpulse_db', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('news_articles')) {
          db.createObjectStore('news_articles', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('news_sources')) {
          db.createObjectStore('news_sources', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('exchange_notices')) {
          db.createObjectStore('exchange_notices', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function getAllArticles(): Promise<NewsArticle[]> {
  const db = await getDb();
  const list = await db.getAll('news_articles');
  return list.sort((a, b) => b.publishedAt - a.publishedAt);
}

export async function getAllSources(): Promise<NewsSource[]> {
  const db = await getDb();
  const list = await db.getAll('news_sources');
  // 寫死為全部開啟且僅保留管理員定義之來源
  const catalogIds = new Set(CLIENT_DEFAULT_SOURCES.map((s) => s.id));
  return list
    .filter((s) => catalogIds.has(s.id))
    .map((s) => ({ ...s, isEnabled: true, isCustom: false }));
}

export async function getAllExchangeNotices(): Promise<ExchangeNotice[]> {
  const db = await getDb();
  const list = await db.getAll('exchange_notices');
  return list.sort((a, b) => b.publishedAt - a.publishedAt);
}

export async function putArticle(article: NewsArticle): Promise<void> {
  const db = await getDb();
  await db.put('news_articles', article);
}

export async function putArticles(articles: NewsArticle[]): Promise<void> {
  if (articles.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('news_articles', 'readwrite');
  for (const a of articles) {
    await tx.store.put(a);
  }
  await tx.done;
}

export async function putSources(sources: NewsSource[]): Promise<void> {
  if (sources.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('news_sources', 'readwrite');
  for (const s of sources) {
    await tx.store.put({ ...s, isEnabled: true, isCustom: false });
  }
  await tx.done;
}

export async function replaceExchangeNotices(notices: ExchangeNotice[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('exchange_notices', 'readwrite');
  await tx.store.clear();
  for (const n of notices) {
    await tx.store.put(n);
  }
  await tx.done;
}

export async function ensureDefaultSourcesSeeded(
  prefs: UserPreferences,
  updatePrefs: (next: Partial<UserPreferences>) => void,
): Promise<NewsSource[]> {
  const db = await getDb();
  const existingSources = await db.getAll('news_sources');
  const existingMap = new Map(existingSources.map((s) => [s.id, s]));

  const needsReset =
    prefs.sourceCatalogVersion < CLIENT_CATALOG_VERSION ||
    existingSources.length !== CLIENT_DEFAULT_SOURCES.length ||
    existingSources.some((s) => s.isCustom || !s.isEnabled);

  if (needsReset) {
    const tx = db.transaction('news_sources', 'readwrite');
    await tx.store.clear();
    for (const def of CLIENT_DEFAULT_SOURCES) {
      const prev = existingMap.get(def.id);
      await tx.store.put({
        ...def,
        isEnabled: true,
        isCustom: false,
        lastCrawledAt: prev?.lastCrawledAt ?? null,
        lastArticleCount: prev?.lastArticleCount ?? 0,
        lastError: prev?.lastError ?? null,
      });
    }
    await tx.done;

    const validIds = new Set(CLIENT_DEFAULT_SOURCES.map((s) => s.id));
    const sourceNameMap = new Map(CLIENT_DEFAULT_SOURCES.map((s) => [s.id, s.name]));
    const arts = await db.getAll('news_articles');
    const artTx = db.transaction('news_articles', 'readwrite');
    for (const art of arts) {
      if (!art.isBookmarked && !validIds.has(art.sourceId)) {
        await artTx.store.delete(art.id);
      } else {
        const nextName = sourceNameMap.get(art.sourceId);
        if (nextName && nextName !== art.sourceName) {
          await artTx.store.put({ ...art, sourceName: nextName });
        }
      }
    }
    await artTx.done;

    updatePrefs({
      sourceCatalogVersion: CLIENT_CATALOG_VERSION,
      keywords: [],
      watchedSourceIds: [],
    });
    return getAllSources();
  }

  return getAllSources();
}

export async function pruneOldCacheGenerations(currentGen: number): Promise<void> {
  const db = await getDb();
  const articles = await db.getAll('news_articles');
  const tx = db.transaction('news_articles', 'readwrite');
  for (const art of articles) {
    if (!art.isBookmarked && art.cacheLaunchGen < currentGen) {
      await tx.store.delete(art.id);
    }
  }
  await tx.done;
}

export async function mergeCrawledArticles(
  incoming: NewsArticle[],
  currentGen: number,
): Promise<void> {
  if (incoming.length === 0) return;
  const db = await getDb();
  const existing = await db.getAll('news_articles');
  const existingMap = new Map(existing.map((a) => [a.id, a]));
  const incomingIds = new Set(incoming.map((a) => a.id));
  const tx = db.transaction('news_articles', 'readwrite');

  // 未收藏的舊文章每次更新皆清除，僅保留當輪最新抓取清單與已收藏文章
  for (const prev of existing) {
    if (!prev.isBookmarked && !incomingIds.has(prev.id)) {
      await tx.store.delete(prev.id);
    }
  }

  for (const art of incoming) {
    const prev = existingMap.get(art.id);
    await tx.store.put({
      ...art,
      isRead: prev ? prev.isRead : false,
      isBookmarked: prev ? prev.isBookmarked : false,
      cacheLaunchGen: currentGen,
    });
  }
  await tx.done;
}

export async function trimExcessArticlesForSource(
  sourceId: string,
  maxArticles: number,
): Promise<void> {
  const db = await getDb();
  const articles = await db.getAll('news_articles');
  const cacheItems = articles
    .filter((a) => a.sourceId === sourceId && !a.isBookmarked)
    .sort((a, b) => b.publishedAt - a.publishedAt);

  if (cacheItems.length <= maxArticles) return;
  const toDelete = cacheItems.slice(maxArticles);
  const tx = db.transaction('news_articles', 'readwrite');
  for (const art of toDelete) {
    await tx.store.delete(art.id);
  }
  await tx.done;
}
