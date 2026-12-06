import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { sortWithLatestPerSourceFirst } from '../lib/articleSort.ts';
import {
  ensureDefaultSourcesSeeded,
  getAllArticles,
  getAllExchangeNotices,
  getAllSources,
  mergeCrawledArticles,
  pruneOldCacheGenerations,
  putArticle,
  putArticles,
  putSources,
  replaceExchangeNotices,
  trimExcessArticlesForSource,
} from '../lib/db.ts';
import { CLIENT_DEFAULT_SOURCES } from '../lib/defaultSources.ts';
import {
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
  ThemeMode,
  UserPreferences,
} from '../types/finpulse.ts';

export interface SessionExtractedContent {
  fullText: string;
  imageUrl: string | null;
}

const FIXED_MAX_ARTICLES_PER_SOURCE = 15;
// 前端在線狀態自動刷新檢查間隔（對應 80% 排程之約 6 分鐘週期）
const AUTO_SYNC_INTERVAL_MS = 6 * 60_000;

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

  // Feed filters (visitor browsing/filtering only)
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

  // Appearance & reader font scale (only user-editable display settings)
  setThemeMode: (mode: ThemeMode) => void;
  setReaderFontScale: (scale: number) => void;

  // Snackbar
  snackbarMessage: string | null;
  showSnackbar: (msg: string) => void;
}

const FinPulseContext = createContext<FinPulseContextValue | null>(null);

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
    const [nextArticles, nextSources, nextNotices] = await Promise.all([
      getAllArticles(),
      getAllSources(),
      getAllExchangeNotices(),
    ]);
    setArticles(nextArticles);
    setSources(nextSources);
    setNotices(nextNotices);
  }, []);

  const loadStaticNewsSnapshot = useCallback(
    async (currentGen: number): Promise<StaticNewsSnapshot | null> => {
      try {
        const res = await fetch(`./data/news.json?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return null;
        const snap = (await res.json()) as StaticNewsSnapshot;
        if (!snap || !Array.isArray(snap.articles) || snap.articles.length === 0) {
          return null;
        }
        await mergeCrawledArticles(snap.articles, currentGen);
        if (Array.isArray(snap.sources) && snap.sources.length > 0) {
          const existing = await getAllSources();
          const mergedSources = existing.map((s) => {
            const snapSrc = snap.sources.find((item) => item.id === s.id);
            if (!snapSrc) return { ...s, isEnabled: true };
            return {
              ...s,
              isEnabled: true,
              lastCrawledAt: snapSrc.lastCrawledAt ?? s.lastCrawledAt,
              lastArticleCount: snapSrc.lastArticleCount ?? s.lastArticleCount,
              lastError: snapSrc.lastError ?? s.lastError,
            };
          });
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
      showSnackbar('離線中，無法更新');
      return;
    }

    setIsCrawling(true);
    try {
      const currentPrefs = prefsRef.current;
      // 永遠使用寫死且全部開啟的權威來源目錄
      const authoritativeSources = CLIENT_DEFAULT_SOURCES.map((s) => ({
        ...s,
        isEnabled: true,
      }));

      let usedStaticFallback = false;
      try {
        const res = await fetch('/api/crawl', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            maxArticlesPerSource: FIXED_MAX_ARTICLES_PER_SOURCE,
          }),
        });

        const ct = res.headers.get('content-type') || '';
        if (!res.ok || !ct.includes('application/json')) {
          usedStaticFallback = true;
        } else {
          const data = (await res.json()) as CrawlApiResponse;
          const allIncoming: NewsArticle[] = [];
          const resultMap = new Map(data.results.map((r) => [r.sourceId, r]));

          const nextSources = authoritativeSources.map((src) => {
            const r = resultMap.get(src.id);
            if (!r) return src;
            allIncoming.push(...r.articles);
            return {
              ...src,
              isEnabled: true,
              lastCrawledAt: data.completedAt,
              lastArticleCount: r.articles.length,
              lastError: r.error,
            };
          });

          await putSources(nextSources);
          await mergeCrawledArticles(allIncoming, currentPrefs.appLaunchGeneration);
          for (const src of nextSources) {
            await trimExcessArticlesForSource(src.id, FIXED_MAX_ARTICLES_PER_SOURCE);
          }

          updatePreferences({ lastCrawlTimestamp: data.completedAt });
          await refreshFromDb();
          setIsStaticMode(false);
          showSnackbar(`已更新 ${data.totalFetched} 篇新聞`);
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
          showSnackbar(`已更新 ${snap.articles.length} 篇新聞`);
        } else {
          showSnackbar('更新失敗');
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
        if (!silent) showSnackbar('離線中，無法同步');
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
              showSnackbar(`已同步 ${data.notices.length} 則公告`);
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
              showSnackbar(`已同步 ${snap.notices.length} 則公告`);
            }
          } else if (!silent) {
            showSnackbar('同步失敗');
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
      const hasCachedFeedArticles = existingArticles.some((a) => !a.isBookmarked);
      let existingNotices = await getAllExchangeNotices();
      let loadedFromSnapshot = false;

      if (online && !hasCachedFeedArticles) {
        const snap = await loadStaticNewsSnapshot(currentPrefs.appLaunchGeneration);
        if (snap) {
          loadedFromSnapshot = true;
          if (currentPrefs.lastCrawlTimestamp === 0) {
            currentPrefs = { ...currentPrefs, lastCrawlTimestamp: snap.updated_at || Date.now() };
            prefsRef.current = currentPrefs;
            savePreferences(currentPrefs);
            if (!cancelled) setPreferences(currentPrefs);
          }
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

        if (
          online &&
          (!loadedFromSnapshot ||
            Date.now() - currentPrefs.lastCrawlTimestamp >= AUTO_SYNC_INTERVAL_MS)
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
        Date.now() - p.lastCrawlTimestamp >= AUTO_SYNC_INTERVAL_MS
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

    const sortedItems = sortWithLatestPerSourceFirst(
      filteredItems,
      (item) => item.article,
    );

    const visibleUnreadCount = sortedItems.filter((i) => !i.article.isRead).length;

    const availableSources: SourceFilterOption[] = sources
      .map((s) => ({
        id: s.id,
        name: s.name,
        category: s.category,
        count: sourceCountMap.get(s.id) ?? 0,
      }))
      .filter((s) =>
        selectedCategories.length === 0 ? true : selectedCategories.includes(s.category),
      )
      .sort((a, b) => b.count - a.count);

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
      items: sortedItems,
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
    showSnackbar(`已標為已讀 (${unreadVisible.length})`);
  }, [feedState.items, showSnackbar]);

  const requestToggleBookmark = useCallback(
    (article: NewsArticle) => {
      if (article.isBookmarked) {
        setPendingUnbookmarkArticle(article);
      } else {
        const updated = { ...article, isBookmarked: true };
        void putArticle(updated).then(() => {
          setArticles((prev) => prev.map((a) => (a.id === article.id ? updated : a)));
          showSnackbar('已收藏');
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
    setPendingUnbookmarkArticle(null);
    showSnackbar('已解除收藏');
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
          error: '離線模式',
        };
      }

      try {
        if (isStaticMode) {
          return {
            fullText: null,
            imageUrl: null,
            error: '請點選下方「開啟原文」閱讀全文',
          };
        }
        const res = await fetch(
          `/api/article/extract?url=${encodeURIComponent(article.url)}`,
        );
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) {
          return {
            fullText: null,
            imageUrl: null,
            error: '請點選下方「開啟原文」閱讀全文',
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
          error: data.error || '無法載入全文',
        };
      } catch {
        return {
          fullText: null,
          imageUrl: null,
          error: '無法載入全文',
        };
      }
    },
    [isStaticMode],
  );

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
    setThemeMode,
    setReaderFontScale,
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
