---
name: finpulse-web
description: 從零建置「財經快報 FinPulse」財經新聞與多國交易所資訊瀏覽 Web 應用程式（React 19 + TypeScript + Vite 前端與 Node.js 20+ Express 代理後端）。涵蓋多來源財經新聞爬蟲、進階多詞與排除搜尋、多維度複選篩選、線上文章閱讀器、台美交易所即時公告、關注來源與關鍵字管理及 Sapphire 雙主題設定。
---

# 財經快報 FinPulse — 網頁版專案建置指南

本指南為「**財經快報 FinPulse**」Web 應用程式的完整從零開發藍圖，包含技術堆疊、目錄架構、資料型別、Node.js 代理 API 契約、IndexedDB 暫存治理規則，以及各模組參考規格。

---

## 1. 系統架構與技術選型

由於瀏覽器受限於 CORS 同源政策，且 SEC EDGAR、TWSE 與 Nasdaq 官方端點強制要求自訂 `User-Agent` 標頭，本專案採用 **SPA 前端 + 無狀態 Node.js 爬取代理後端** 架構：

- **前端框架與語言**：React 19 + TypeScript 5 + Vite 6
- **路由模式**：`react-router-dom` v7（4 個主分頁 `/`, `/exchanges`, `/sources`, `/settings` 與文章閱讀器 `/article/:id`）
- **圖示庫**：`lucide-react`（統一使用確切指定之向量圖示元件）
- **瀏覽器儲存**：
  - `IndexedDB`（`idb` v8）：儲存 3 個 Object Store — `news_articles`（`keyPath: 'id'`）、`news_sources`（`keyPath: 'id'`）、`exchange_notices`（`keyPath: 'id'`）
  - `localStorage`（鍵名 `finpulse_prefs_v1`）：儲存 `UserPreferences` JSON 物件
- **後端代理（`Node.js 20+` + `Express 4`）**：
  - HTTP 請求：`undici`
  - HTML / XML 解析：`cheerio`
  - CSV 解析：`csv-parse/sync`（RFC-4180 標準引號與多行欄位支援）
  - SHA-256 雜湊：Node 內建 `node:crypto`（前端若需產生來源 ID 使用 Web Crypto API `crypto.subtle.digest('SHA-256', ...)`）

---

## 2. 專案目錄結構

```text
finpulse-web/
├── package.json
├── tsconfig.json
├── vite.config.ts
├── index.html                        # 載入 Google Fonts (Plus Jakarta Sans / Noto Sans TC / JetBrains Mono / Newsreader)
├── server/
│   ├── index.ts                      # Express 靜態資源託管與 3 支代理 API 端點
│   ├── ssrf.ts                       # URL 協定與私有 IP 段檢查
│   ├── sources.ts                    # CATALOG_VERSION = 4 的 12 個預設來源與備援網址
│   ├── scraper.ts                    # 新聞 Feed 爬取 (Anue JSON / RSS / Atom / HTML) 與正文即時抽取
│   └── exchanges.ts                  # 台股 TWSE/TPEx/MOPS 與美股 NYSE/NASDAQ/SEC 8-K 解析引擎
└── src/
    ├── main.tsx
    ├── App.tsx                       # ResponsiveShell (BottomNav / NavigationRail)、Snackbar、解除收藏確認彈窗
    ├── styles/
    │   └── tokens.css                # Sapphire Light/Dark CSS 變數、字型階層與圓角 Tokens
    ├── types/
    │   └── finpulse.ts               # 核心介面與列舉型別
    ├── lib/
    │   ├── db.ts                     # IndexedDB 初始化、CRUD、2-launch 修剪、來源上限修剪、Byte 統計
    │   ├── preferences.ts            # localStorage 讀寫與預設值夾限
    │   ├── searchFilter.ts           # SearchFilterEngine (查詢解析、排除詞、全文/僅標題比對、位置提示)
    │   ├── hash.ts                   # sha256Hex24 (SHA-256 前 12 bytes 小寫 24 碼 hex)
    │   └── formatters.ts             # 相對時間、Asia/Taipei 格式化、formatByteSize
    ├── hooks/
    │   └── useFinPulseStore.ts       # 全域狀態、篩選衍生計算、自動更新排程、線上狀態偵測
    └── components/
        ├── FeedView.tsx              # Tab 1：新聞總覽
        ├── ExchangeView.tsx          # Tab 2：交易所公告
        ├── ReaderView.tsx            # 次頁：線上文章閱讀器 (/article/:id)
        ├── SourcesView.tsx           # Tab 3：新聞來源與關注清單
        └── SettingsView.tsx          # Tab 4：顯示設定與瀏覽暫存管理
```

---

## 3. 資料模型與型別定義 (`src/types/finpulse.ts`)

```ts
export type ThemeMode = 'light' | 'dark'; // 預設 'dark'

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
  transientFullContent: string | null; // 該閱讀工作階段抽取之正文，存放於記憶體 Map<articleId, string>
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
```

---

## 4. 後端代理 API 契約 (`server/index.ts`)

### 4.1 SSRF 防護 (`server/ssrf.ts`)
所有接收外部 URL 的端點（`/api/crawl` 之自訂 `feedUrl` 與 `/api/article/extract` 之 `url`）皆須先通過驗證：
1. 僅允許 `http:` 與 `https:` 協定。
2. 拒絕 `localhost` 與任何解析後屬於以下 CIDR 的 IP：`127.0.0.0/8`、`10.0.0.0/8`、`172.16.0.0/12`、`192.168.0.0/16`、`169.254.0.0/16`、`100.64.0.0/10`、`::1`、`fc00::/7`、`fe80::/10`。

### 4.2 端點規格
1. **`POST /api/crawl`**
   - **Request Body**：`{ sources: NewsSource[], maxArticlesPerSource: number }`
   - **執行邏輯**：將 `maxArticlesPerSource` 夾限至 `5..500`，篩出 `isEnabled === true` 的來源並以 `Promise.allSettled` 並行爬取，依序執行候選備援網址重試、格式自動偵測與日期正規化。
   - **Response (`200 OK`)**：
     ```json
     {
       "totalFetched": 42,
       "succeededSources": 8,
       "failedSources": 1,
       "results": [
         { "sourceId": "cnyes_headline", "sourceName": "鉅亨網", "articles": [], "error": null }
       ],
       "completedAt": 1764920000000
     }
     ```

2. **`GET /api/article/extract?url=<encodedUrl>`**
   - **執行邏輯**：執行 SSRF 驗證後，以行動版 UA 發出請求，移除雜訊節點後抽取 `og:image` 與 `<p>` 正文段落。
   - **Response**：
     - 抽取成功 (`200`)：`{ "fullText": "...", "imageUrl": "https://..." }`
     - 驗證錯誤 (`400`)：`{ "error": "無效的網址" }`
     - `401`/`403`、非 `2xx` 或動態渲染空內容（`200` 帶錯誤欄位）：`{ "fullText": null, "imageUrl": null, "error": "..." }`（3 種確切錯誤訊息詳見 `references/sources-and-scrapers.md` 第 2.3 節）。

3. **`GET /api/exchanges/sync`**
   - **執行邏輯**：並行抓取台灣（TWSE/TPEx/MOPS）與美國（Nasdaq Trader / NYSE CSV / SEC EDGAR 8-K）公告，進行代碼翻譯、時間轉換、ID 去重與最新交易日過濾。
   - **Response (`200 OK`)**：`{ "notices": ExchangeNotice[], "statuses": ExchangeSyncStatus[], "syncedAt": number }`

---

## 5. 瀏覽器資料同步與暫存生命週期 (`src/lib/db.ts`)

1. **預設來源初始化與版本升級 (`ensureDefaultSourcesSeeded`)**：
   - 當 `preferences.sourceCatalogVersion < 4`：
     - 若 `< 3`：刪除所有 `isCustom === false` 來源，寫入 12 筆預設來源，並刪除 `isBookmarked === false` 且 `sourceId` 不在現存來源清單中的文章。
     - 若 `=== 3`：補齊缺失的預設來源，並更新既有預設來源之 `name`、`feedUrl`、`siteUrl`、`category`。
     - 將既有文章的 `sourceName` 同步更新為對應來源之最新 `name`，最後將 `sourceCatalogVersion` 設為 `4`。
2. **雙世代暫存修剪 (`CACHE_RETENTION_LAUNCHES = 2`)**：
   - 應用程式啟動時若 `navigator.onLine === true`：
     1. 將 `appLaunchGeneration` 遞增 `1`（最小為 `1`）並存入 `localStorage`。
     2. 將 IndexedDB 中 `cacheLaunchGen === 0` 的文章補填為 `currentGen`。
     3. 計算 `minRetainedGen = Math.max(1, currentGen - 1)`，刪除所有 `isBookmarked === false && cacheLaunchGen > 0 && cacheLaunchGen < minRetainedGen` 的文章。
3. **單一來源篇數修剪 (`trimExcessArticlesForSource`)**：
   - 每次 `/api/crawl` 成功合併寫入文章（保留既有 `isRead`、`isBookmarked` 狀態，更新標題、摘要、圖片 URL、發布時間、抓取時間與 `cacheLaunchGen = currentGen`）後，針對每個 `isEnabled === true` 來源：
     - 篩出該來源 `isBookmarked === false` 的文章，依 `publishedAt` 降序排序後刪除第 `maxArticlesPerSource` 筆之後的所有文章。
     - `isBookmarked === true` 的文章不受篇數上限與雙世代修剪影響。
4. **資料容量統計計算 (`calculateStorageOverview`) 與格式化函式 (`src/lib/formatters.ts`)**：
   - 以 `TextEncoder().encode(JSON.stringify(record)).length` 計算精確位元組數：
     - `cacheBytes` = 所有 `isBookmarked === false` 之 `news_articles` 與全數 `exchange_notices` 總位元組數
     - `bookmarksBytes` = 所有 `isBookmarked === true` 之 `news_articles` 總位元組數
     - `totalBytes = cacheBytes + bookmarksBytes`
   - `formatByteSize(bytes)`：`bytes < 1024` 輸出 `${bytes} B`；`bytes < 1048576` 輸出 `${(bytes / 1024).toFixed(1)} KB`；其餘輸出 `${(bytes / 1048576).toFixed(2)} MB`。
   - `formatRelativeTime(epochMs)`：計算 `diffSec = Math.max(0, Math.floor((Date.now() - epochMs) / 1000))`；`< 60` 回傳 `剛剛`、`< 3600` 回傳 `${Math.floor(diffSec / 60)} 分鐘前`、`< 86400` 回傳 `${Math.floor(diffSec / 3600)} 小時前`、`>= 86400` 回傳 `${Math.floor(diffSec / 86400)} 天前`。
5. **自動定時刷新觸發條件**：
   - 若 `autoCrawlIntervalHours > 0`（`6`、`12` 或 `24`），在應用程式啟動完成時與 `document.visibilitychange`（`visibilityState === 'visible'`）事件觸發時檢查：若 `navigator.onLine === true` 且 `Date.now() - lastCrawlTimestamp >= autoCrawlIntervalHours * 3_600_000`，自動呼叫 `crawlNewsNow()`。

---

## 6. 模組參考文件索引

建置專案時，請依序讀取以下三份完整規格文件：
- [`references/design-tokens.md`](references/design-tokens.md) — Sapphire 明亮／深暗雙主題完整 CSS 色票、字型載入與 12 級字級表、圓角與無障礙規範。
- [`references/sources-and-scrapers.md`](references/sources-and-scrapers.md) — 12 個預設新聞來源 URL、備援清單、RSS/JSON/HTML/正文抽取演算法，以及台美交易所 API 端點、民國年／時區轉換與代碼表。
- [`references/screens-and-interactions.md`](references/screens-and-interactions.md) — 響應式導覽殼層、`SearchFilterEngine` 演算法、4 大主分頁與線上閱讀器之精確狀態、尺寸與互動邏輯。
