import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  ExchangeNotice,
  NewsArticle,
  NewsSource,
  StorageOverviewStats,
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
  return db.getAll('news_sources');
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

export async function deleteArticle(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('news_articles', id);
}

export async function putSource(source: NewsSource): Promise<void> {
  const db = await getDb();
  await db.put('news_sources', source);
}

export async function putSources(sources: NewsSource[]): Promise<void> {
  if (sources.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('news_sources', 'readwrite');
  for (const s of sources) {
    await tx.store.put(s);
  }
  await tx.done;
}

export async function deleteSourceAndCache(sourceId: string): Promise<void> {
  const db = await getDb();
  await db.delete('news_sources', sourceId);
  const articles = await db.getAll('news_articles');
  const tx = db.transaction('news_articles', 'readwrite');
  for (const art of articles) {
    if (art.sourceId === sourceId && !art.isBookmarked) {
      await tx.store.delete(art.id);
    }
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

export async function clearCacheOnly(): Promise<void> {
  const db = await getDb();
  const articles = await db.getAll('news_articles');
  const artTx = db.transaction('news_articles', 'readwrite');
  for (const art of articles) {
    if (!art.isBookmarked) {
      await artTx.store.delete(art.id);
    }
  }
  await artTx.done;
  await db.clear('exchange_notices');
}

export async function clearAllBookmarks(deleteRecords: boolean): Promise<void> {
  const db = await getDb();
  const articles = await db.getAll('news_articles');
  const tx = db.transaction('news_articles', 'readwrite');
  for (const art of articles) {
    if (art.isBookmarked) {
      if (deleteRecords) {
        await tx.store.delete(art.id);
      } else {
        await tx.store.put({ ...art, isBookmarked: false });
      }
    }
  }
  await tx.done;
}

export async function ensureDefaultSourcesSeeded(
  prefs: UserPreferences,
  updatePrefs: (next: Partial<UserPreferences>) => void,
): Promise<NewsSource[]> {
  const db = await getDb();
  const existingSources = await db.getAll('news_sources');

  if (prefs.sourceCatalogVersion < CLIENT_CATALOG_VERSION || existingSources.length === 0) {
    if (prefs.sourceCatalogVersion < 3 || existingSources.length === 0) {
      const customSources = existingSources.filter((s) => s.isCustom);
      const tx = db.transaction('news_sources', 'readwrite');
      await tx.store.clear();
      for (const s of [...CLIENT_DEFAULT_SOURCES, ...customSources]) {
        await tx.store.put(s);
      }
      await tx.done;

      const validIds = new Set([...CLIENT_DEFAULT_SOURCES, ...customSources].map((s) => s.id));
      const allArts = await db.getAll('news_articles');
      const artTx = db.transaction('news_articles', 'readwrite');
      for (const art of allArts) {
        if (!art.isBookmarked && !validIds.has(art.sourceId)) {
          await artTx.store.delete(art.id);
        }
      }
      await artTx.done;
    } else if (prefs.sourceCatalogVersion === 3) {
      const existingMap = new Map(existingSources.map((s) => [s.id, s]));
      const tx = db.transaction('news_sources', 'readwrite');
      for (const def of CLIENT_DEFAULT_SOURCES) {
        const prev = existingMap.get(def.id);
        if (prev) {
          await tx.store.put({
            ...prev,
            name: def.name,
            feedUrl: def.feedUrl,
            siteUrl: def.siteUrl,
            category: def.category,
          });
        } else {
          await tx.store.put(def);
        }
      }
      await tx.done;
    }

    // Sync article sourceName to updated source catalog
    const latestSources = await db.getAll('news_sources');
    const sourceNameMap = new Map(latestSources.map((s) => [s.id, s.name]));
    const arts = await db.getAll('news_articles');
    const artTx = db.transaction('news_articles', 'readwrite');
    for (const art of arts) {
      const nextName = sourceNameMap.get(art.sourceId);
      if (nextName && nextName !== art.sourceName) {
        await artTx.store.put({ ...art, sourceName: nextName });
      }
    }
    await artTx.done;

    updatePrefs({ sourceCatalogVersion: CLIENT_CATALOG_VERSION });
    return latestSources;
  }

  return existingSources;
}

export async function restoreDefaultSources(): Promise<NewsSource[]> {
  const db = await getDb();
  const existing = await db.getAll('news_sources');
  const existingMap = new Map(existing.map((s) => [s.id, s]));
  const tx = db.transaction('news_sources', 'readwrite');
  for (const def of CLIENT_DEFAULT_SOURCES) {
    const prev = existingMap.get(def.id);
    await tx.store.put({
      ...def,
      lastCrawledAt: prev?.lastCrawledAt ?? null,
      lastArticleCount: prev?.lastArticleCount ?? 0,
      lastError: prev?.lastError ?? null,
    });
  }
  await tx.done;
  return db.getAll('news_sources');
}

export async function pruneOldCacheGenerations(currentGen: number): Promise<void> {
  const db = await getDb();
  const articles = await db.getAll('news_articles');
  const minRetainedGen = Math.max(1, currentGen - 1);
  const tx = db.transaction('news_articles', 'readwrite');
  for (const art of articles) {
    if (art.cacheLaunchGen === 0) {
      await tx.store.put({ ...art, cacheLaunchGen: currentGen });
    } else if (!art.isBookmarked && art.cacheLaunchGen > 0 && art.cacheLaunchGen < minRetainedGen) {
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
  const tx = db.transaction('news_articles', 'readwrite');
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

export async function calculateStorageOverview(): Promise<StorageOverviewStats> {
  const db = await getDb();
  const [articles, notices] = await Promise.all([
    db.getAll('news_articles'),
    db.getAll('exchange_notices'),
  ]);
  const encoder = new TextEncoder();

  let cacheBytes = 0;
  let bookmarksBytes = 0;
  let cacheOnlyArticles = 0;
  let bookmarkedArticles = 0;

  for (const art of articles) {
    const len = encoder.encode(JSON.stringify(art)).length;
    if (art.isBookmarked) {
      bookmarksBytes += len;
      bookmarkedArticles += 1;
    } else {
      cacheBytes += len;
      cacheOnlyArticles += 1;
    }
  }

  for (const notice of notices) {
    cacheBytes += encoder.encode(JSON.stringify(notice)).length;
  }

  return {
    totalBytes: cacheBytes + bookmarksBytes,
    cacheBytes,
    bookmarksBytes,
    cacheOnlyArticles,
    bookmarkedArticles,
    exchangeNoticesCount: notices.length,
    totalArticles: articles.length,
  };
}
