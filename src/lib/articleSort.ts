import type { NewsArticle } from '../types/finpulse.ts';

export function compareArticlesByTimeDesc(a: NewsArticle, b: NewsArticle): number {
  if (b.publishedAt !== a.publishedAt) {
    return b.publishedAt - a.publishedAt;
  }
  if (b.fetchedAt !== a.fetchedAt) {
    return b.fetchedAt - a.fetchedAt;
  }
  return a.id.localeCompare(b.id);
}

/**
 * 將每個來源最新的一篇新聞排在最前面（該區塊內部依時間由新到舊排序），
 * 其餘所有新聞接續於後並依發布時間由新到舊排序。
 */
export function sortWithLatestPerSourceFirst<T>(
  items: readonly T[],
  getArticle: (item: T) => NewsArticle,
): T[] {
  if (items.length <= 1) return [...items];

  const sortedByTime = [...items].sort((x, y) =>
    compareArticlesByTimeDesc(getArticle(x), getArticle(y)),
  );

  const seenSources = new Set<string>();
  const latestPerSource: T[] = [];
  const remaining: T[] = [];

  for (const item of sortedByTime) {
    const sourceId = getArticle(item).sourceId;
    if (!seenSources.has(sourceId)) {
      seenSources.add(sourceId);
      latestPerSource.push(item);
    } else {
      remaining.push(item);
    }
  }

  return [...latestPerSource, ...remaining];
}
