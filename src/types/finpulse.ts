export type ThemeMode = 'light' | 'dark';

export type FeedFilterMode = 'ALL' | 'WATCHLIST' | 'BOOKMARKED' | 'CACHE_ONLY';

export type FeedSearchScope = 'ALL_CONTENT' | 'TITLE_ONLY';

export type KeywordMatchMode = 'ANY' | 'ALL';

export type ExchangeRegionFilter = 'ALL' | 'TW' | 'NYSE' | 'NASDAQ';

export type ExchangeCategoryFilter = 'ALL' | 'MARKET_NOTICE' | 'COMPANY_DISCLOSURE';

export type DefaultSourceCategory = '歐美市場' | '亞洲財經' | '總經快訊' | '自訂來源';

export interface NewsArticle {
  id: string;               // sha256(url.trim()).slice(0, 24)
  title: string;
  summary: string;
  url: string;
  imageUrl: string | null;
  sourceId: string;
  sourceName: string;
  sourceCategory: string;
  publishedAt: number;      // Unix epoch milliseconds
  fetchedAt: number;        // Unix epoch milliseconds
  isRead: boolean;
  isBookmarked: boolean;
  cacheLaunchGen: number;   // 啟動世代計數，最小值 1
}

export interface NewsSource {
  id: string;
  name: string;
  feedUrl: string;
  siteUrl: string;
  category: string;
  isEnabled: boolean;
  isCustom: boolean;
  lastCrawledAt: number | null;
  lastArticleCount: number;
  lastError: string | null;
}

export interface ExchangeNotice {
  id: string;               // sha256(uniqueKey).slice(0, 24)
  exchangeCode: 'TWSE' | 'TPEx' | 'NYSE' | 'NASDAQ';
  exchangeName: '台灣證交所' | '櫃買中心' | '紐約證交所' | '那斯達克';
  marketRegion: 'TW' | 'NYSE' | 'NASDAQ';
  noticeCategory:
    | '重大訊息'
    | '市場公告'
    | '市場公告(處置)'
    | '市場公告(注意)'
    | '停牌通知'
    | '監理公告'
    | '系統狀態'
    | '8-K重訊';
  ticker: string;
  companyOrIssuer: string;
  title: string;
  detail: string;
  url: string;
  exchangeDateKey: string;  // YYYY-MM-DD（當地交易日）
  localTimeLabel: string;   // MM/dd HH:mm TST | MM/dd HH:mm ET
  publishedAt: number;      // Unix epoch milliseconds
  fetchedAt: number;        // Unix epoch milliseconds
}

export interface ExchangeSyncStatus {
  marketRegion: 'TW' | 'NYSE' | 'NASDAQ';
  label: '台灣 TWSE/TPEx' | '紐約 NYSE' | '那斯達克';
  count: number;
  tradingDateKey: string;   // YYYY-MM-DD
  statusNote: string | null;
}

export interface UserPreferences {
  keywords: string[];                 // 預設 []
  watchedSourceIds: string[];         // 預設 []
  autoCrawlIntervalHours: 0 | 6 | 12 | 24; // 預設 6
  lastCrawlTimestamp: number;         // 預設 0
  maxArticlesPerSource: number;       // 預設 5，允許範圍 5..500
  sourceCatalogVersion: number;       // 預設 0，初始化後寫入 4
  appLaunchGeneration: number;        // 預設 1，每次在線啟動 +1
  themeMode: ThemeMode;               // 預設 'dark'
  readerFontScale: number;            // 預設 1.0，允許範圍 0.85..1.40
}

export interface ParsedSearchQuery {
  raw: string;
  includedTerms: string[];
  excludedTerms: string[];
  isActive: boolean;
}

export interface ArticleDisplayItem {
  article: NewsArticle;
  matchedKeywords: string[];
  isWatchedSource: boolean;
  isInWatchlist: boolean;             // matchedKeywords.length > 0 || isWatchedSource
  searchMatchHint: '命中內文' | null;
}

export interface SourceFilterOption {
  id: string;
  name: string;
  category: string;
  count: number;
}

export interface ReaderSessionState {
  status: 'loading' | 'ready' | 'error';
  article?: NewsArticle;
  transientFullContent: string | null;
  transientImageUrl: string | null;
  extractionError: string | null;
  errorMessage?: string;
}

export interface StorageOverviewStats {
  totalBytes: number;
  cacheBytes: number;
  bookmarksBytes: number;
  cacheOnlyArticles: number;
  bookmarkedArticles: number;
  exchangeNoticesCount: number;
  totalArticles: number;
}

export interface CrawlSourceResult {
  sourceId: string;
  sourceName: string;
  articles: NewsArticle[];
  error: string | null;
}

export interface CrawlApiResponse {
  totalFetched: number;
  succeededSources: number;
  failedSources: number;
  results: CrawlSourceResult[];
  completedAt: number;
}

export interface ExchangeSyncApiResponse {
  notices: ExchangeNotice[];
  statuses: ExchangeSyncStatus[];
  syncedAt: number;
}

export interface StaticNewsSnapshot {
  updated_at: number;
  updated_at_iso: string;
  total_articles: number;
  sources: NewsSource[];
  articles: NewsArticle[];
}

export interface StaticExchangesSnapshot {
  updated_at: number;
  updated_at_iso: string;
  notices: ExchangeNotice[];
  statuses: ExchangeSyncStatus[];
}
