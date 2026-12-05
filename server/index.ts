import express from 'express';
import type { CrawlSourceResult, NewsSource } from '../src/types/finpulse.ts';
import { syncExchangeNotices } from './exchanges.ts';
import { clampMaxArticles, fetchFullArticle, scrapeSource } from './scraper.ts';
import { DEFAULT_SOURCES } from './sources.ts';
import { assertSafeExternalUrl } from './ssrf.ts';

export function createApiRouter() {
  const router = express.Router();

  router.post('/crawl', async (req, res) => {
    try {
      const body = req.body as {
        sources?: NewsSource[];
        maxArticlesPerSource?: number;
      };
      const inputSources = Array.isArray(body?.sources) && body.sources.length > 0
        ? body.sources
        : DEFAULT_SOURCES;
      const limit = clampMaxArticles(body?.maxArticlesPerSource ?? 5);
      const enabledSources = inputSources.filter((s) => s && s.isEnabled);

      const settled = await Promise.allSettled(
        enabledSources.map(async (src): Promise<CrawlSourceResult> => {
          try {
            await assertSafeExternalUrl(src.feedUrl);
          } catch (err) {
            return {
              sourceId: src.id,
              sourceName: src.name,
              articles: [],
              error: err instanceof Error ? err.message : '無效的來源網址',
            };
          }
          return scrapeSource(src, limit);
        }),
      );

      const results: CrawlSourceResult[] = settled.map((item, idx) => {
        if (item.status === 'fulfilled') return item.value;
        const src = enabledSources[idx];
        return {
          sourceId: src?.id ?? 'unknown',
          sourceName: src?.name ?? 'Unknown',
          articles: [],
          error: item.reason instanceof Error ? item.reason.message : '爬取異常',
        };
      });

      const totalFetched = results.reduce((sum, r) => sum + r.articles.length, 0);
      const succeededSources = results.filter((r) => !r.error && r.articles.length > 0).length;
      const failedSources = results.filter((r) => Boolean(r.error)).length;

      res.json({
        totalFetched,
        succeededSources,
        failedSources,
        results,
        completedAt: Date.now(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '爬取失敗',
      });
    }
  });

  router.get('/article/extract', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    if (!rawUrl.trim()) {
      res.status(400).json({ error: '無效的網址' });
      return;
    }

    try {
      await assertSafeExternalUrl(rawUrl);
    } catch {
      res.status(400).json({ error: '無效的網址' });
      return;
    }

    try {
      const extracted = await fetchFullArticle(rawUrl);
      res.json({
        fullText: extracted.fullText,
        imageUrl: extracted.imageUrl,
        ...(extracted.error ? { error: extracted.error } : {}),
      });
    } catch (err) {
      res.json({
        fullText: null,
        imageUrl: null,
        error: err instanceof Error ? err.message : '無法讀取原文',
      });
    }
  });

  router.get('/exchanges/sync', async (_req, res) => {
    try {
      const data = await syncExchangeNotices();
      res.json(data);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '交易所公告同步失敗',
      });
    }
  });

  return router;
}
