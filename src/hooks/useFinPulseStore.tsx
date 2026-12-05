import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  calculateStorageOverview,
  clearAllBookmarks,
  clearCacheOnly,
  deleteSourceAndCache,
  ensureDefaultSourcesSeeded,
  getAllArticles,
  getAllExchangeNotices,
  getAllSources,
  mergeCrawledArticles,
  pruneOldCacheGenerations,
  putArticle,
  putArticles,
  putSource,
  putSources,
  replaceExchangeNotices,
  restoreDefaultSources,
  trimExcessArticlesForSource,
} from '../lib/db.ts';
import { sha256Hex24 } from '../lib/hash.ts';
import {
  clampMaxArticlesPerSource,
  clampReaderFontScale,
  loadPreferences,
  savePreferences,
} from '../lib/preferences.ts';
import {
  matchesArticle,
  matchesExchangeNotice,
  parseQuery,
  resolveSearchMatchHint,
} from '../lib/searchFilter.ts';
import type {
  ArticleDisplayItem,
  CrawlApiResponse,
  ExchangeCategoryFilter,
  ExchangeNotice,
  ExchangeRegionFilter,
  ExchangeSyncApiResponse,
  ExchangeSyncStatus,
  FeedFilterMode,
  FeedSearchScope,
  KeywordMatchMode,
  NewsArticle,
  NewsSource,
  SourceFilterOption,
  StaticExchangesSnapshot,
  StaticNewsSnapshot,
  StorageOverviewStats,
  ThemeMode,
  UserPreferences,
} from '../types/finpulse.ts';

export interface SessionExtractedContent {
  fullText: string;
  imageUrl: string | null;
}

interface FinPulseContextValue {
  isReady: boolean;
  isOnline: boolean;
  isCrawling: boolean;
  isSyncingExchanges: boolean;
  isStaticMode: boolean;

  preferences: UserPreferences;
  articles: NewsArticle[];
  sources: NewsSource[];
  notices: ExchangeNotice[];
  exchangeStatuses: ExchangeSyncStatus[];
  storageStats: StorageOverviewStats;

  // Feed filters
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  searchScope: FeedSearchScope;
  setSearchScope: (s: FeedSearchScope) => void;
  filterMode: FeedFilterMode;
  setFilterMode: (m: FeedFilterMode) => void;
  unreadOnly: boolean;
  setUnreadOnly: (v: boolean) => void;
  selectedKeywords: string[];
  toggleKeywordFilter: (kw: string) => void;
  clearKeywordFilters: () => void;
  keywordMatchMode: KeywordMatchMode;
  setKeywordMatchMode: (m: KeywordMatchMode) => void;
  selectedCategories: string[];
  toggleCategoryFilter: (cat: string) => void;
  clearCategoryFilters: () => void;
  selectedSourceIds: string[];
  toggleSourceFilter: (id: string) => void;
  clearSourceFilters: () => void;
  resetAllFeedFilters: () => void;

  // Derived Feed state
  feedState: {
    items: ArticleDisplayItem[];
    totalCount: number;
    unreadCount: number;
    visibleUnreadCount: number;
    watchlistMatchedCount: number;
    bookmarkedCount: number;
    keywordCounts: Record<string, number>;
    availableSources: SourceFilterOption[];
    highlightTerms: string[];
    activeFilterCount: number;
    advancedFilterCount: number;
  };

  // Exchange filters
  exchangeSearchQuery: string;
  setExchangeSearchQuery: (q: string) => void;
  exchangeSelectedRegions: Exclude<ExchangeRegionFilter, 'ALL'>[];
  toggleExchangeRegion: (r: Exclude<ExchangeRegionFilter, 'ALL'>) => void;
  clearExchangeRegions: () => void;
  exchangeCategoryFilter: ExchangeCategoryFilter;
  setExchangeCategoryFilter: (c: ExchangeCategoryFilter) => void;
  resetExchangeFilters: () => void;
  filteredNotices: ExchangeNotice[];
  exchangeHighlightTerms: string[];

  // Actions
  crawlNewsNow: () => Promise<void>;
  syncExchangeNoticesNow: (silent?: boolean) => Promise<void>;
  markArticleRead: (articleId: string, isRead: boolean) => Promise<void>;
  markAllVisibleRead: () => Promise<void>;
  requestToggleBookmark: (article: NewsArticle) => void;
  confirmUnbookmark: () => Promise<void>;
  cancelUnbookmark: () => void;
  pendingUnbookmarkArticle: NewsArticle | null;

  // Reader session cache
  getSessionExtracted: (articleId: string) => SessionExtractedContent | undefined;
  extractArticleContent: (
    article: NewsArticle,
  ) => Promise<{ fullText: string | null; imageUrl: string | null; error: string | null }>;

  // Preferences & Sources mutations
  addKeyword: (kw: string) => void;
  removeKeyword: (kw: string) => void;
  toggleWatchSource: (sourceId: string) => void;
  toggleSourceEnabled: (sourceId: string) => Promise<void>;
  setAllSourcesEnabled: (enabled: boolean) => Promise<void>;
  saveSource: (input: {
    existingId?: string;
    name: string;
    feedUrl: string;
    category: string;
  }) => Promise<void>;
  deleteSource: (sourceId: string) => Promise<void>;
  restoreSourcesToDefault: () => Promise<void>;
  setThemeMode: (mode: ThemeMode) => void;
  setReaderFontScale: (scale: number) => void;
  setMaxArticlesPerSource: (val: number) => Promise<void>;
  setAutoCrawlIntervalHours: (hours: 0 | 6 | 12 | 24) => void;
  clearNewsCacheOnly: () => Promise<void>;
  clearBookmarksAction: (deleteRecords: boolean) => Promise<void>;

  // Snackbar
  snackbarMessage: string | null;
  showSnackbar: (msg: string) => void;
}

const FinPulseContext = createContext<FinPulseContextValue | null>(null);

const EMPTY_STORAGE: StorageOverviewStats = {
  totalBytes: 0,
  cacheBytes: 0,
  bookmarksBytes: 0,
  cacheOnlyArticles: 0,
  bookmarkedArticles: 0,
  exchangeNoticesCount: 0,
  totalArticles: 0,
};

export const FinPulseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isReady, setIsReady] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [isCrawling, setIsCrawling] = useState(false);
  const [isSyncingExchanges, setIsSyncingExchanges] = useState(false);
  const [isStaticMode, setIsStaticMode] = useState(false);

  const [preferences, setPreferences] = useState<UserPreferences>(() => loadPreferences());
  const prefsRef = useRef<UserPreferences>(preferences);

  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [sources, setSources] = useState<NewsSource[]>([]);
  const [notices, setNotices] = useState<ExchangeNotice[]>([]);
  const [exchangeStatuses, setExchangeStatuses] = useState<ExchangeSyncStatus[]>([]);
  const [storageStats, setStorageStats] = useState<StorageOverviewStats>(EMPTY_STORAGE);

  // Feed filters
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<FeedSearchScope>('ALL_CONTENT');
  const [filterMode, setFilterMode] = useState<FeedFilterMode>('ALL');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [selectedKeywords, setSelectedKeywords] = useState<string[]>([]);
  const [keywordMatchMode, setKeywordMatchMode] = useState<KeywordMatchMode>('ANY');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);

  // Exchange filters
  const [exchangeSearchQuery, setExchangeSearchQuery] = useState('');
  const [exchangeSelectedRegions, setExchangeSelectedRegions] = useState<
    Exclude<ExchangeRegionFilter, 'ALL'>[]
  >([]);
  const [exchangeCategoryFilter, setExchangeCategoryFilter] =
    useState<ExchangeCategoryFilter>('ALL');

  // Reader session cache (in-memory)
  const sessionFullContentRef = useRef<Map<string, SessionExtractedContent>>(new Map());
  const [sessionCacheVersion, setSessionCacheVersion] = useState(0);

  // Dialog & snackbar
  const [pendingUnbookmarkArticle, setPendingUnbookmarkArticle] =
    useState<NewsArticle | null>(null);
  const [snackbarMessage, setSnackbarMessage] = useState<string | null>(null);
  const snackbarTimerRef = useRef<number | null>(null);

  const showSnackbar = useCallback((msg: string) => {
    setSnackbarMessage(msg);
    if (snackbarTimerRef.current) {
      window.clearTimeout(snackbarTimerRef.current);
    }
    snackbarTimerRef.current = window.setTimeout(() => {
      setSnackbarMessage(null);
      snackbarTimerRef.current = null;
    }, 3500);
  }, []);

  const updatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    setPreferences((prev) => {
      const next: UserPreferences = { ...prev, ...patch };
      prefsRef.current = next;
      savePreferences(next);
      return next;
    });
  }, []);

  const refreshFromDb = useCallback(async () => {
    const [nextArticles, nextSources, nextNotices, nextStats] = await Promise.all([
      getAllArticles(),
      getAllSources(),
      getAllExchangeNotices(),
      calculateStorageOverview(),
    ]);
    setArticles(nextArticles);
    setSources(nextSources);
    setNotices(nextNotices);
    setStorageStats(nextStats);
  }, []);

  const loadStaticNewsSnapshot = useCallback(
    async (currentGen: number): Promise<StaticNewsSnapshot | null> => {
      try {
        const res = await fetch(`./data/news.json?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return null;
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('json') && !ct.includes('text/plain')) {
          // Some static servers serve .json with application/octet-stream, still try parsing
        }
        const snap = (await res.json()) as StaticNewsSnapshot;
        if (!snap || !Array.isArray(snap.articles) || snap.articles.length === 0) {
          return null;
        }
        await mergeCrawledArticles(snap.articles, currentGen);
        if (Array.isArray(snap.sources) && snap.sources.length > 0) {
          const existing = await getAllSources();
          const existingMap = new Map(existing.map((s) => [s.id, s]));
          const mergedSources = existing.map((s) => {
            const snapSrc = snap.sources.find((item) => item.id === s.id);
            if (!snapSrc) return s;
            return {
              ...s,
              lastCrawledAt: snapSrc.lastCrawledAt ?? s.lastCrawledAt,
              lastArticleCount: snapSrc.lastArticleCount ?? s.lastArticleCount,
              lastError: snapSrc.lastError ?? s.lastError,
            };
          });
          for (const snapSrc of snap.sources) {
            if (!existingMap.has(snapSrc.id)) {
              mergedSources.push(snapSrc);
            }
          }
          await putSources(mergedSources);
        }
        return snap;
      } catch {
        return null;
      }
    },
    [],
  );

  const loadStaticExchangesSnapshot = useCallback(async (): Promise<StaticExchangesSnapshot | null> => {
    try {
      const res = await fetch(`./data/exchanges.json?t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const snap = (await res.json()) as StaticExchangesSnapshot;
      if (!snap || !Array.isArray(snap.notices)) return null;
      await replaceExchangeNotices(snap.notices);
      if (Array.isArray(snap.statuses)) {
        setExchangeStatuses(snap.statuses);
      }
      return snap;
    } catch {
      return null;
    }
  }, []);

  const crawlNewsNow = useCallback(async () => {
    if (isCrawling) return;
    if (!navigator.onLine) {
      showSnackbar('目前處於離線模式，無法更新新聞');
      return;
    }

    setIsCrawling(true);
    try {
      const currentSources = await getAllSources();
      const currentPrefs = prefsRef.current;

      let usedStaticFallback = false;
      try {
        const res = await fetch('/api/crawl', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sources: currentSources,
            maxArticlesPerSource: currentPrefs.maxArticlesPerSource,
          }),
        });

        const ct = res.headers.get('content-type') || '';
        if (!res.ok || !ct.includes('application/json')) {
          usedStaticFallback = true;
        } else {
          const data = (await res.json()) as CrawlApiResponse;
          const allIncoming: NewsArticle[] = [];
          const resultMap = new Map(data.results.map((r) => [r.sourceId, r]));

          const nextSources = currentSources.map((src) => {
            const r = resultMap.get(src.id);
            if (!r) return src;
            allIncoming.push(...r.articles);
            return {
              ...src,
              lastCrawledAt: data.completedAt,
              lastArticleCount: r.articles.length,
              lastError: r.error,
            };
          });

          await putSources(nextSources);
          await mergeCrawledArticles(allIncoming, currentPrefs.appLaunchGeneration);
          for (const src of nextSources) {
            if (src.isEnabled) {
              await trimExcessArticlesForSource(src.id, currentPrefs.maxArticlesPerSource);
            }
          }

          updatePreferences({ lastCrawlTimestamp: data.completedAt });
          await refreshFromDb();
          setIsStaticMode(false);
          showSnackbar(
            `已更新 ${data.totalFetched} 篇新聞（成功 ${data.succeededSources} 個來源）`,
          );
          return;
        }
      } catch {
        usedStaticFallback = true;
      }

      if (usedStaticFallback) {
        setIsStaticMode(true);
        const snap = await loadStaticNewsSnapshot(currentPrefs.appLaunchGeneration);
        if (snap) {
          updatePreferences({ lastCrawlTimestamp: snap.updated_at || Date.now() });
          await refreshFromDb();
          showSnackbar(`已同步靜態排程快照（${snap.articles.length} 篇新聞）`);
        } else {
          showSnackbar('同步失敗，請稍後再試');
        }
      }
    } finally {
      setIsCrawling(false);
    }
  }, [isCrawling, loadStaticNewsSnapshot, refreshFromDb, showSnackbar, updatePreferences]);

  const syncExchangeNoticesNow = useCallback(
    async (silent = false) => {
      if (isSyncingExchanges) return;
      if (!navigator.onLine) {
        if (!silent) showSnackbar('目前處於離線模式，無法同步交易所公告');
        return;
      }

      setIsSyncingExchanges(true);
      try {
        let usedStaticFallback = false;
        try {
          const res = await fetch('/api/exchanges/sync');
          const ct = res.headers.get('content-type') || '';
          if (!res.ok || !ct.includes('application/json')) {
            usedStaticFallback = true;
          } else {
            const data = (await res.json()) as ExchangeSyncApiResponse;
            await replaceExchangeNotices(data.notices);
            setExchangeStatuses(data.statuses);
            await refreshFromDb();
            if (!silent) {
              showSnackbar(`已同步 ${data.notices.length} 則台美交易所公告`);
            }
            return;
          }
        } catch {
          usedStaticFallback = true;
        }

        if (usedStaticFallback) {
          setIsStaticMode(true);
          const snap = await loadStaticExchangesSnapshot();
          if (snap) {
            await refreshFromDb();
            if (!silent) {
              showSnackbar(`已載入靜態交易所快照（${snap.notices.length} 則）`);
            }
          } else if (!silent) {
            showSnackbar('無法同步交易所公告');
          }
        }
      } finally {
        setIsSyncingExchanges(false);
      }
    },
    [isSyncingExchanges, loadStaticExchangesSnapshot, refreshFromDb, showSnackbar],
  );

  // Initial bootstrap
  useEffect(() => {
    let cancelled = false;

    async function init() {
      let currentPrefs = loadPreferences();
      const online = typeof navigator !== 'undefined' ? navigator.onLine : true;

      if (online) {
        const nextGen = Math.max(1, currentPrefs.appLaunchGeneration + 1);
        currentPrefs = { ...currentPrefs, appLaunchGeneration: nextGen };
        prefsRef.current = currentPrefs;
        savePreferences(currentPrefs);
        setPreferences(currentPrefs);
      }

      await ensureDefaultSourcesSeeded(currentPrefs, (patch) => {
        currentPrefs = { ...currentPrefs, ...patch };
        prefsRef.current = currentPrefs;
        savePreferences(currentPrefs);
        if (!cancelled) setPreferences(currentPrefs);
      });

      if (online) {
        await pruneOldCacheGenerations(currentPrefs.appLaunchGeneration);
      }

      let existingArticles = await getAllArticles();
      let existingNotices = await getAllExchangeNotices();

      // If fresh session (e.g. first visit on GitHub Pages or clean browser), bootstrap from static snapshots
      if (online && existingArticles.length === 0) {
        const snap = await loadStaticNewsSnapshot(currentPrefs.appLaunchGeneration);
        if (snap && currentPrefs.lastCrawlTimestamp === 0) {
          currentPrefs = { ...currentPrefs, lastCrawlTimestamp: snap.updated_at || Date.now() };
          prefsRef.current = currentPrefs;
          savePreferences(currentPrefs);
          if (!cancelled) setPreferences(currentPrefs);
        }
        existingArticles = await getAllArticles();
      }

      if (online && existingNotices.length === 0) {
        await loadStaticExchangesSnapshot();
        existingNotices = await getAllExchangeNotices();
      }

      if (!cancelled) {
        await refreshFromDb();
        setIsReady(true);

        // Auto-crawl trigger if stale & interval > 0
        if (
          online &&
          currentPrefs.autoCrawlIntervalHours > 0 &&
          Date.now() - currentPrefs.lastCrawlTimestamp >=
            currentPrefs.autoCrawlIntervalHours * 3_600_000
        ) {
          void crawlNewsNow();
        }
      }
    }

    void init();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Online/offline and visibility listeners
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      const p = prefsRef.current;
      if (
        navigator.onLine &&
        p.autoCrawlIntervalHours > 0 &&
        Date.now() - p.lastCrawlTimestamp >= p.autoCrawlIntervalHours * 3_600_000
      ) {
        void crawlNewsNow();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [crawlNewsNow]);

  // Filter helpers
  const toggleKeywordFilter = useCallback((kw: string) => {
    setSelectedKeywords((prev) =>
      prev.includes(kw) ? prev.filter((item) => item !== kw) : [...prev, kw],
    );
  }, []);

  const clearKeywordFilters = useCallback(() => setSelectedKeywords([]), []);

  const toggleCategoryFilter = useCallback(
    (cat: string) => {
      setSelectedCategories((prev) => {
        const nextCats = prev.includes(cat)
          ? prev.filter((c) => c !== cat)
          : [...prev, cat];
        if (nextCats.length > 0) {
          setSelectedSourceIds((prevSrcIds) =>
            prevSrcIds.filter((sid) => {
              const s = sources.find((src) => src.id === sid);
              return s ? nextCats.includes(s.category) : false;
            }),
          );
        }
        return nextCats;
      });
    },
    [sources],
  );

  const clearCategoryFilters = useCallback(() => setSelectedCategories([]), []);

  const toggleSourceFilter = useCallback((id: string) => {
    setSelectedSourceIds((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id],
    );
  }, []);

  const clearSourceFilters = useCallback(() => setSelectedSourceIds([]), []);

  const resetAllFeedFilters = useCallback(() => {
    setSearchQuery('');
    setUnreadOnly(false);
    setFilterMode('ALL');
    setSelectedKeywords([]);
    setKeywordMatchMode('ANY');
    setSelectedSourceIds([]);
    setSelectedCategories([]);
  }, []);

  // Derived Feed State
  const feedState = useMemo(() => {
    const parsedQuery = parseQuery(searchQuery);
    const watchedSet = new Set(preferences.watchedSourceIds);
    const lowerKeywords = preferences.keywords.map((k) => ({
      raw: k,
      lower: k.toLowerCase(),
    }));

    const keywordCounts: Record<string, number> = {};
    for (const kw of preferences.keywords) {
      keywordCounts[kw] = 0;
    }

    let unreadCount = 0;
    let watchlistMatchedCount = 0;
    let bookmarkedCount = 0;
    const sourceCountMap = new Map<string, number>();

    const enriched = articles.map((article) => {
      const sessionCached = sessionFullContentRef.current.get(article.id);
      const haystack = `${article.title}\n${article.summary}\n${sessionCached?.fullText ?? ''}`.toLowerCase();
      const matchedKeywords = lowerKeywords
        .filter((k) => haystack.includes(k.lower))
        .map((k) => k.raw);

      for (const mk of matchedKeywords) {
        keywordCounts[mk] = (keywordCounts[mk] ?? 0) + 1;
      }

      const isWatchedSource = watchedSet.has(article.sourceId);
      const isInWatchlist = matchedKeywords.length > 0 || isWatchedSource;

      if (!article.isRead) unreadCount += 1;
      if (isInWatchlist) watchlistMatchedCount += 1;
      if (article.isBookmarked) bookmarkedCount += 1;

      sourceCountMap.set(article.sourceId, (sourceCountMap.get(article.sourceId) ?? 0) + 1);

      return {
        article,
        matchedKeywords,
        isWatchedSource,
        isInWatchlist,
        sessionFullText: sessionCached?.fullText ?? null,
      };
    });

    const filteredItems: ArticleDisplayItem[] = [];
    for (const row of enriched) {
      const { article, matchedKeywords, isWatchedSource, isInWatchlist, sessionFullText } = row;

      if (filterMode === 'WATCHLIST' && !isInWatchlist) continue;
      if (filterMode === 'BOOKMARKED' && !article.isBookmarked) continue;
      if (filterMode === 'CACHE_ONLY' && article.isBookmarked) continue;
      if (unreadOnly && article.isRead) continue;

      if (selectedCategories.length > 0 && !selectedCategories.includes(article.sourceCategory)) {
        continue;
      }
      if (selectedSourceIds.length > 0 && !selectedSourceIds.includes(article.sourceId)) {
        continue;
      }

      if (selectedKeywords.length > 0) {
        if (keywordMatchMode === 'ANY') {
          const anyHit = selectedKeywords.some((kw) => matchedKeywords.includes(kw));
          if (!anyHit) continue;
        } else {
          const allHit = selectedKeywords.every((kw) => matchedKeywords.includes(kw));
          if (!allHit) continue;
        }
      }

      if (!matchesArticle(article, parsedQuery, searchScope, sessionFullText)) {
        continue;
      }

      const searchMatchHint = resolveSearchMatchHint(
        article,
        parsedQuery,
        searchScope,
        sessionFullText,
      );

      filteredItems.push({
        article,
        matchedKeywords,
        isWatchedSource,
        isInWatchlist,
        searchMatchHint,
      });
    }

    const visibleUnreadCount = filteredItems.filter((i) => !i.article.isRead).length;

    const availableSources: SourceFilterOption[] = sources
      .map((s) => ({
        id: s.id,
        name: s.name,
        category: s.category,
        count: sourceCountMap.get(s.id) ?? 0,
        isEnabled: s.isEnabled,
      }))
      .filter((s) => (s.isEnabled || s.count > 0))
      .filter((s) =>
        selectedCategories.length === 0 ? true : selectedCategories.includes(s.category),
      )
      .sort((a, b) => b.count - a.count)
      .map(({ id, name, category, count }) => ({ id, name, category, count }));

    const highlightTerms = Array.from(
      new Set([...parsedQuery.includedTerms, ...selectedKeywords]),
    );

    const advancedFilterCount =
      (searchQuery.trim() ? 1 : 0) +
      selectedKeywords.length +
      selectedSourceIds.length +
      selectedCategories.length;

    const activeFilterCount =
      advancedFilterCount + (unreadOnly ? 1 : 0) + (filterMode !== 'ALL' ? 1 : 0);

    return {
      items: filteredItems,
      totalCount: articles.length,
      unreadCount,
      visibleUnreadCount,
      watchlistMatchedCount,
      bookmarkedCount,
      keywordCounts,
      availableSources,
      highlightTerms,
      activeFilterCount,
      advancedFilterCount,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    articles,
    sources,
    preferences.keywords,
    preferences.watchedSourceIds,
    searchQuery,
    searchScope,
    filterMode,
    unreadOnly,
    selectedKeywords,
    keywordMatchMode,
    selectedCategories,
    selectedSourceIds,
    sessionCacheVersion,
  ]);

  // Exchange filters
  const toggleExchangeRegion = useCallback((r: Exclude<ExchangeRegionFilter, 'ALL'>) => {
    setExchangeSelectedRegions((prev) =>
      prev.includes(r) ? prev.filter((item) => item !== r) : [...prev, r],
    );
  }, []);

  const clearExchangeRegions = useCallback(() => setExchangeSelectedRegions([]), []);

  const resetExchangeFilters = useCallback(() => {
    setExchangeSearchQuery('');
    setExchangeSelectedRegions([]);
    setExchangeCategoryFilter('ALL');
  }, []);

  const { filteredNotices, exchangeHighlightTerms } = useMemo(() => {
    const parsed = parseQuery(exchangeSearchQuery);
    const list = notices.filter((n) => {
      if (
        exchangeSelectedRegions.length > 0 &&
        !exchangeSelectedRegions.includes(n.marketRegion)
      ) {
        return false;
      }
      if (exchangeCategoryFilter === 'MARKET_NOTICE') {
        if (n.noticeCategory === '重大訊息' || n.noticeCategory === '8-K重訊') return false;
      } else if (exchangeCategoryFilter === 'COMPANY_DISCLOSURE') {
        if (n.noticeCategory !== '重大訊息' && n.noticeCategory !== '8-K重訊') return false;
      }
      return matchesExchangeNotice(n, parsed);
    });
    return {
      filteredNotices: list,
      exchangeHighlightTerms: parsed.includedTerms,
    };
  }, [notices, exchangeSearchQuery, exchangeSelectedRegions, exchangeCategoryFilter]);

  // Article actions
  const markArticleRead = useCallback(
    async (articleId: string, isRead: boolean) => {
      const target = articles.find((a) => a.id === articleId);
      if (!target || target.isRead === isRead) return;
      const updated = { ...target, isRead };
      await putArticle(updated);
      setArticles((prev) => prev.map((a) => (a.id === articleId ? updated : a)));
    },
    [articles],
  );

  const markAllVisibleRead = useCallback(async () => {
    const unreadVisible = feedState.items
      .filter((item) => !item.article.isRead)
      .map((item) => ({ ...item.article, isRead: true }));
    if (unreadVisible.length === 0) return;

    await putArticles(unreadVisible);
    const updatedSet = new Set(unreadVisible.map((a) => a.id));
    setArticles((prev) =>
      prev.map((a) => (updatedSet.has(a.id) ? { ...a, isRead: true } : a)),
    );
    showSnackbar(`已將 ${unreadVisible.length} 篇新聞標為已讀`);
  }, [feedState.items, showSnackbar]);

  const requestToggleBookmark = useCallback(
    (article: NewsArticle) => {
      if (article.isBookmarked) {
        setPendingUnbookmarkArticle(article);
      } else {
        const updated = { ...article, isBookmarked: true };
        void putArticle(updated).then(async () => {
          setArticles((prev) => prev.map((a) => (a.id === article.id ? updated : a)));
          setStorageStats(await calculateStorageOverview());
          showSnackbar('已加入收藏');
        });
      }
    },
    [showSnackbar],
  );

  const confirmUnbookmark = useCallback(async () => {
    const target = pendingUnbookmarkArticle;
    if (!target) return;
    const updated = { ...target, isBookmarked: false };
    await putArticle(updated);
    setArticles((prev) => prev.map((a) => (a.id === target.id ? updated : a)));
    setStorageStats(await calculateStorageOverview());
    setPendingUnbookmarkArticle(null);
    showSnackbar('已解除收藏並移回新聞暫存');
  }, [pendingUnbookmarkArticle, showSnackbar]);

  const cancelUnbookmark = useCallback(() => {
    setPendingUnbookmarkArticle(null);
  }, []);

  // Reader content extraction
  const getSessionExtracted = useCallback(
    (articleId: string) => sessionFullContentRef.current.get(articleId),
    [],
  );

  const extractArticleContent = useCallback(
    async (
      article: NewsArticle,
    ): Promise<{ fullText: string | null; imageUrl: string | null; error: string | null }> => {
      const cached = sessionFullContentRef.current.get(article.id);
      if (cached) {
        return {
          fullText: cached.fullText,
          imageUrl: cached.imageUrl,
          error: null,
        };
      }

      if (!navigator.onLine) {
        return {
          fullText: null,
          imageUrl: null,
          error: '目前為離線模式',
        };
      }

      try {
        const res = await fetch(
          `/api/article/extract?url=${encodeURIComponent(article.url)}`,
        );
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) {
          return {
            fullText: null,
            imageUrl: null,
            error: '靜態託管模式不支援即時正文代理抽取，請點選「瀏覽器開啟原文」閱讀',
          };
        }
        const data = (await res.json()) as {
          fullText?: string | null;
          imageUrl?: string | null;
          error?: string;
        };
        if (data.fullText) {
          sessionFullContentRef.current.set(article.id, {
            fullText: data.fullText,
            imageUrl: data.imageUrl ?? null,
          });
          setSessionCacheVersion((v) => v + 1);
          return {
            fullText: data.fullText,
            imageUrl: data.imageUrl ?? null,
            error: null,
          };
        }
        return {
          fullText: null,
          imageUrl: data.imageUrl ?? null,
          error: data.error || '無法讀取原文內容',
        };
      } catch {
        return {
          fullText: null,
          imageUrl: null,
          error: '連線逾時或無法擷取原文',
        };
      }
    },
    [],
  );

  // Preferences & Sources mutations
  const addKeyword = useCallback(
    (kw: string) => {
      const clean = kw.trim();
      if (!clean) return;
      if (preferences.keywords.includes(clean)) return;
      updatePreferences({ keywords: [...preferences.keywords, clean] });
    },
    [preferences.keywords, updatePreferences],
  );

  const removeKeyword = useCallback(
    (kw: string) => {
      updatePreferences({
        keywords: preferences.keywords.filter((k) => k !== kw),
      });
      setSelectedKeywords((prev) => prev.filter((k) => k !== kw));
    },
    [preferences.keywords, updatePreferences],
  );

  const toggleWatchSource = useCallback(
    (sourceId: string) => {
      const exists = preferences.watchedSourceIds.includes(sourceId);
      const next = exists
        ? preferences.watchedSourceIds.filter((id) => id !== sourceId)
        : [...preferences.watchedSourceIds, sourceId];
      updatePreferences({ watchedSourceIds: next });
    },
    [preferences.watchedSourceIds, updatePreferences],
  );

  const toggleSourceEnabled = useCallback(
    async (sourceId: string) => {
      const target = sources.find((s) => s.id === sourceId);
      if (!target) return;
      const updated = { ...target, isEnabled: !target.isEnabled };
      await putSource(updated);
      setSources((prev) => prev.map((s) => (s.id === sourceId ? updated : s)));
    },
    [sources],
  );

  const setAllSourcesEnabled = useCallback(
    async (enabled: boolean) => {
      const updated = sources.map((s) => ({ ...s, isEnabled: enabled }));
      await putSources(updated);
      setSources(updated);
    },
    [sources],
  );

  const saveSource = useCallback(
    async (input: {
      existingId?: string;
      name: string;
      feedUrl: string;
      category: string;
    }) => {
      const cleanName = input.name.trim();
      const cleanUrl = input.feedUrl.trim();
      const cleanCategory = input.category.trim() || '自訂來源';
      const parsed = new URL(cleanUrl);
      const siteUrl = `${parsed.protocol}//${parsed.host}`;

      if (input.existingId) {
        const prev = sources.find((s) => s.id === input.existingId);
        if (!prev) return;
        const updated: NewsSource = {
          ...prev,
          name: cleanName,
          feedUrl: cleanUrl,
          siteUrl,
          category: cleanCategory,
        };
        await putSource(updated);
        setSources((list) => list.map((s) => (s.id === updated.id ? updated : s)));
        showSnackbar('已更新新聞來源');
      } else {
        const hash = await sha256Hex24(cleanUrl);
        const newId = `custom_${hash}`;
        const created: NewsSource = {
          id: newId,
          name: cleanName,
          feedUrl: cleanUrl,
          siteUrl,
          category: cleanCategory,
          isEnabled: true,
          isCustom: true,
          lastCrawledAt: null,
          lastArticleCount: 0,
          lastError: null,
        };
        await putSource(created);
        setSources((list) => [...list.filter((s) => s.id !== newId), created]);
        showSnackbar('已新增自訂新聞來源');
      }
    },
    [showSnackbar, sources],
  );

  const deleteSource = useCallback(
    async (sourceId: string) => {
      await deleteSourceAndCache(sourceId);
      updatePreferences({
        watchedSourceIds: preferences.watchedSourceIds.filter((id) => id !== sourceId),
      });
      setSelectedSourceIds((prev) => prev.filter((id) => id !== sourceId));
      await refreshFromDb();
      showSnackbar('已刪除來源並清理相關暫存');
    },
    [preferences.watchedSourceIds, refreshFromDb, showSnackbar, updatePreferences],
  );

  const restoreSourcesToDefault = useCallback(async () => {
    const next = await restoreDefaultSources();
    setSources(next);
    showSnackbar('已還原預設新聞來源');
  }, [showSnackbar]);

  const setThemeMode = useCallback(
    (mode: ThemeMode) => {
      updatePreferences({ themeMode: mode });
    },
    [updatePreferences],
  );

  const setReaderFontScale = useCallback(
    (scale: number) => {
      updatePreferences({ readerFontScale: clampReaderFontScale(scale) });
    },
    [updatePreferences],
  );

  const setMaxArticlesPerSource = useCallback(
    async (val: number) => {
      const clamped = clampMaxArticlesPerSource(val);
      updatePreferences({ maxArticlesPerSource: clamped });
      const currentSources = await getAllSources();
      for (const s of currentSources) {
        await trimExcessArticlesForSource(s.id, clamped);
      }
      await refreshFromDb();
      showSnackbar(`單一來源篇數上限已設為 ${clamped} 篇`);
    },
    [refreshFromDb, showSnackbar, updatePreferences],
  );

  const setAutoCrawlIntervalHours = useCallback(
    (hours: 0 | 6 | 12 | 24) => {
      updatePreferences({ autoCrawlIntervalHours: hours });
    },
    [updatePreferences],
  );

  const clearNewsCacheOnly = useCallback(async () => {
    await clearCacheOnly();
    await refreshFromDb();
    showSnackbar('已清除新聞暫存（保留已收藏文章）');
  }, [refreshFromDb, showSnackbar]);

  const clearBookmarksAction = useCallback(
    async (deleteRecords: boolean) => {
      await clearAllBookmarks(deleteRecords);
      await refreshFromDb();
      showSnackbar(deleteRecords ? '已清空所有收藏新聞' : '已取消收藏並移回新聞暫存');
    },
    [refreshFromDb, showSnackbar],
  );

  const value: FinPulseContextValue = {
    isReady,
    isOnline,
    isCrawling,
    isSyncingExchanges,
    isStaticMode,
    preferences,
    articles,
    sources,
    notices,
    exchangeStatuses,
    storageStats,
    searchQuery,
    setSearchQuery,
    searchScope,
    setSearchScope,
    filterMode,
    setFilterMode,
    unreadOnly,
    setUnreadOnly,
    selectedKeywords,
    toggleKeywordFilter,
    clearKeywordFilters,
    keywordMatchMode,
    setKeywordMatchMode,
    selectedCategories,
    toggleCategoryFilter,
    clearCategoryFilters,
    selectedSourceIds,
    toggleSourceFilter,
    clearSourceFilters,
    resetAllFeedFilters,
    feedState,
    exchangeSearchQuery,
    setExchangeSearchQuery,
    exchangeSelectedRegions,
    toggleExchangeRegion,
    clearExchangeRegions,
    exchangeCategoryFilter,
    setExchangeCategoryFilter,
    resetExchangeFilters,
    filteredNotices,
    exchangeHighlightTerms,
    crawlNewsNow,
    syncExchangeNoticesNow,
    markArticleRead,
    markAllVisibleRead,
    requestToggleBookmark,
    confirmUnbookmark,
    cancelUnbookmark,
    pendingUnbookmarkArticle,
    getSessionExtracted,
    extractArticleContent,
    addKeyword,
    removeKeyword,
    toggleWatchSource,
    toggleSourceEnabled,
    setAllSourcesEnabled,
    saveSource,
    deleteSource,
    restoreSourcesToDefault,
    setThemeMode,
    setReaderFontScale,
    setMaxArticlesPerSource,
    setAutoCrawlIntervalHours,
    clearNewsCacheOnly,
    clearBookmarksAction,
    snackbarMessage,
    showSnackbar,
  };

  return <FinPulseContext.Provider value={value}>{children}</FinPulseContext.Provider>;
};

export function useFinPulseStore(): FinPulseContextValue {
  const ctx = useContext(FinPulseContext);
  if (!ctx) {
    throw new Error('useFinPulseStore must be used inside FinPulseProvider');
  }
  return ctx;
}
