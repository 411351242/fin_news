# 新聞來源目錄、爬蟲引擎與交易所端點規格 (`server/sources.ts`, `server/scraper.ts`, `server/exchanges.ts`)

---

## 1. 預設新聞來源清單 (`CATALOG_VERSION = 4`)

在 `server/sources.ts` 中定義這 12 筆不可遺漏的預設來源：

| id | name | category | isEnabled | feedUrl | siteUrl |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `cnyes_headline` | `鉅亨網` | `亞洲財經` | `true` | `https://api.cnyes.com/media/api/v1/newslist/category/headline?limit=20` | `https://news.cnyes.com` |
| `cnbc_markets` | `CNBC Mrk` | `歐美市場` | `true` | `https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664` | `https://www.cnbc.com` |
| `yahoo_finance_us` | `YahooFinance` | `歐美市場` | `true` | `https://feeds.finance.yahoo.com/rss/2.0/headline?s=%5EGSPC,%5EIXIC,NVDA,AAPL,MSFT,TSM&region=US&lang=en-US` | `https://finance.yahoo.com` |
| `nikkei_chinese` | `日經中文` | `亞洲財經` | `true` | `https://cn.nikkei.com/rss.html` | `https://cn.nikkei.com` |
| `wsj_markets` | `WSJ Mrk(快)` | `歐美市場` | `true` | `https://feeds.content.dowjones.io/public/rss/RSSMarketsMain` | `https://www.wsj.com/finance` |
| `wsj_economy` | `WSJ Eco(快)` | `總經快訊` | `true` | `https://feeds.content.dowjones.io/public/rss/socialeconomyfeed` | `https://www.wsj.com/economy` |
| `nyt_business` | `紐時 Bus` | `歐美市場` | `true` | `https://rss.nytimes.com/services/xml/rss/nyt/Business.xml` | `https://www.nytimes.com/section/business` |
| `nyt_economy` | `紐時 Eco` | `總經快訊` | `false` | `https://rss.nytimes.com/services/xml/rss/nyt/Economy.xml` | `https://www.nytimes.com/section/business/economy` |
| `bloomberg_markets` | `彭博 Mkt(快)` | `歐美市場` | `true` | `https://feeds.bloomberg.com/markets/news.rss` | `https://www.bloomberg.com/markets` |
| `bloomberg_economics` | `彭博 Eco(快)` | `總經快訊` | `false` | `https://feeds.bloomberg.com/economics/news.rss` | `https://www.bloomberg.com/economics` |
| `marketwatch_top` | `MarketWatch` | `歐美市場` | `true` | `https://feeds.content.dowjones.io/public/rss/mw_topstories` | `https://www.marketwatch.com` |
| `ft_markets` | `FT市場(快)` | `歐美市場` | `false` | `https://www.ft.com/markets?format=rss` | `https://www.ft.com/markets` |

### 備援候選網址清單 (`buildCandidateUrls`)
對單一來源執行爬取時，依序嘗試以下去重清單，直到任一網址成功解析出至少 1 篇文章為止：
- 當 `source.id === 'yahoo_finance_us'` 或 `source.feedUrl`（不分大小寫）包含 `'finance.yahoo.com'`：
  1. `source.feedUrl`
  2. `https://finance.yahoo.com/rss/topstories`
  3. `https://finance.yahoo.com/news/rssindex`
  4. `https://news.google.com/rss/search?q=when:24h+site:finance.yahoo.com&hl=en-US&gl=US&ceid=US:en`
- 當 `source.id === 'nikkei_chinese'` 或 `source.feedUrl`（不分大小寫）包含 `'cn.nikkei.com'`：
  1. `source.feedUrl`
  2. `https://zh.cn.nikkei.com/rss.html`
  3. `https://news.google.com/rss/search?q=when:3d+site:cn.nikkei.com&hl=zh-TW&gl=TW&ceid=TW:zh-Hant`
- 其餘來源：`[source.feedUrl]`。

---

## 2. 新聞爬取與線上正文抽取引擎 (`server/scraper.ts`)

### 2.1 HTTP 請求標頭與逾時
- **Feed 列表爬取（允許自動跟隨 Redirect、總逾時 `20_000ms`）**：
  - `User-Agent`: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36`
  - `Accept`: `application/rss+xml, application/xml, text/xml, application/json, text/html;q=0.9, */*;q=0.8`
  - `Accept-Language`: `zh-TW,zh;q=0.9,en-US;q=0.8,en;q=0.7`
  - `Cache-Control`: `no-cache`
- **單篇文章正文抽取（總逾時 `20_000ms`）**：
  - `User-Agent`: `Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36`
  - `Accept-Language`: `zh-TW,zh;q=0.9,en;q=0.8`

### 2.2 格式自動偵測與解析 (`limit = clamp(maxArticles, 5, 500)`)
將回應字串執行 `.trimStart()` 後，依下列條件分流（任一階段為空則記錄 `error = '未解析到有效新聞項目'`）：

1. **鉅亨網 JSON API**（`trimmed.startsWith('{')`）：
   - 讀取 `root.items.data` 陣列，跳過 `newsId === 0` 或 `title` 為空之項目，最多取 `limit` 筆。
   - `url`：`https://news.cnyes.com/news/id/${newsId}`
   - `summary`：經 `cleanSnippet` 去除 HTML 標籤並將連續空白壓縮為單一空白；長度 `> 220` 時截斷為前 `217` 字加上 `'…'`；若為空則使用 `title`。
   - `publishedAt`：`publishAt > 0 ? publishAt * 1000 : fetchedAt`。
   - `imageUrl`：`coverSrc?.m?.src`（非空）否則 `coverSrc?.s?.src`（非空），皆無則 `null`。

2. **RSS 2.0 / RDF / Atom XML**（`trimmed.startsWith('<')` 且不分大小寫包含 `'<rss'`、`'<feed'`、`'<rdf:rdf'` 或 `'<?xml'`）：
   - 使用 `cheerio.load(xml, { xmlMode: true })` 解析。
   - 若存在 `<item>` 節點（最多取 `limit` 筆）：
     - `title`：提取文字並二次去除內嵌 HTML 標籤；`link`：取 `<link>` 或 `<guid>`，以 `source.siteUrl` 轉為絕對網址。任一為空則跳過。
     - `summary`：依序取 `<content:encoded>` 或 `<description>` 並套用 `cleanSnippet`，空則回退 `title`。
     - `publishedAt`：依序取 `<pubDate>`、`<dc:date>`、`<date>` 送入 `parseDate`。
     - `imageUrl`：依序取 `<media:content url="...">` → `<media:thumbnail url="...">` → `<enclosure type^="image" url="...">` → 描述 HTML 內第一個 `<img>` 之 `src`（以 `source.siteUrl` 補齊相對路徑，必須以 `http://` 或 `https://` 開頭）。
   - 若無 `<item>`，回退解析 Atom `<entry>` 節點（最多取 `limit` 筆）：
     - 讀取 `<title>`、`link[href]`、`content || summary`、`published || updated` 及第一個 `<img>`。

3. **HTML 新聞頁備援**（其餘回應內容）：
   - 依序選取：`article a[href], h1 a[href], h2 a[href], h3 a[href], a[href*="/news/"], a[href*="/article/"]`。
   - 保留 `href` 以 `http` 開頭（經 `source.siteUrl` 解析後）、`title.length >= 10` 且不重複之連結，最多取 `limit` 筆。
   - 由最近祖先 `article, li, div` 提取第一段 `<p>` 套用 `cleanSnippet`（空則用 `title`）與第一張 `<img src/data-src>`，`publishedAt = fetchedAt`。

4. **日期解析規則 (`parseDate`)**：
   - 空字串直接回傳 `fetchedAt`。
   - 依序解析 RFC 822 / RFC 2822（`EEE, dd MMM yyyy HH:mm:ss Z`、`EEE, dd MMM yyyy HH:mm:ss z`）、ISO 8601（`YYYY-MM-DDTHH:mm:ssZ`、`YYYY-MM-DDTHH:mm:ss±HH:mm`、`YYYY-MM-DDTHH:mm:ss.SSS±HH:mm`）、以及 `yyyy-MM-dd HH:mm:ss`、`yyyy/MM/dd HH:mm:ss`、`yyyy-MM-dd`（皆以 UTC 解讀）。解析失敗或為 `NaN` 回傳 `fetchedAt`。

5. **確定性文章 ID (`deterministicId`)**：
   - `sha256(url.trim()).slice(0, 24)`（取前 12 bytes 轉為 24 碼小寫十六進位字串）。

### 2.3 線上正文抽取 (`fetchFullArticle`)
1. HTTP 狀態為 `401` 或 `403`：回傳錯誤 `'此為訂閱制媒體快訊，請點選下方「瀏覽器開啟原文」閱讀完整報導'`。
2. 非 `2xx` 狀態：回傳錯誤 `'無法讀取原文 (HTTP ${statusCode})'`。
3. 使用 `cheerio` 解析 HTML，提取 `<meta property="og:image">` 之絕對 URL 作為 `imageUrl`。
4. 移除雜訊節點：`script, style, nav, header, footer, aside, form, noscript, iframe, .ad, .ads, .advertisement, .social-share, .related-news, .breadcrumb`。
5. 依優先序選取第一個命中的正文容器：`article` → `[itemprop="articleBody"]` → `.caas-body` → `.article-content, .article-body, #article_body, .post-content, .entry-content` → `main` → `body`。
6. 提取容器內所有 `<p>` 純文字（`.trim()`），保留 `text.length >= 16` 且不分大小寫不包含 `'訂閱'` 與 `'Cookie'` 之段落並去重，以 `'\n\n'` 串接；若段落為空，回退擷取 `<meta name="description">` 之 `content`。
7. 若結果仍為空白，回傳錯誤 `'此網站採用動態渲染，請點選「瀏覽器開啟原文」閱讀完整內容。'`。

---

## 3. 多國交易所即時公告引擎 (`server/exchanges.ts`)

所有 HTTP 請求逾時設為 `45_000ms`；回應字串於解析前先去除開頭 UTF-8 BOM (`\uFEFF`) 與前後空白。預設採用瀏覽器 UA；SEC EDGAR 端點強制使用專屬 UA：`FinPulseExchangeTracker contact@finpulse.app`。

### 3.1 台灣市場 (`marketRegion: 'TW'`, 時區 `Asia/Taipei`, 標籤 `TST`)
以 `Promise.all` 並行執行 6 項抓取任務，若第 1 項與第 2 項皆回傳空陣列，再執行第 7 項 MOPS HTML 備援：
1. **TWSE 上市重大訊息**（`exchangeCode: 'TWSE'`, `exchangeName: '台灣證交所'`, `noticeCategory: '重大訊息'`, URL 固定 `https://mops.twse.com.tw/mops/web/t05sr01_1`, 依 `publishedAt` 降序取前 `120` 筆）：
   - 主端點：`https://openapi.twse.com.tw/v1/opendata/t187ap04_L`（JSON Array，讀取 `公司代號/Code`、`公司名稱/Company/Name`、`主旨/Subject`、`發言日期/出表日期/Date`、`發言時間/Time`、`符合條款/Clause`、`說明/Description`；`detail` 在 `clause` 非空時組合為 `[${clause}] ${detailBody}`，若 `detailBody` 為空則回退 `title`）。
   - 備援端點：`https://mopsfin.twse.com.tw/opendata/t187ap04_L.csv`（RFC-4180 CSV 解析）。
2. **TPEx 上櫃重大訊息**（`exchangeCode: 'TPEx'`, `exchangeName: '櫃買中心'`, `noticeCategory: '重大訊息'`, URL 固定 `https://mops.twse.com.tw/mops/web/t05sr01_1`, 取前 `120` 筆）：
   - 端點：`https://mopsfin.twse.com.tw/opendata/t187ap04_O.csv`（RFC-4180 CSV 解析，依表頭定位 `出表日期`、`發言日期`、`發言時間`、`公司代號`、`公司名稱`、`主旨`、`符合條款`、`說明`）。
3. **TWSE 市場公告新聞**（`exchangeCode: 'TWSE'`, `exchangeName: '台灣證交所'`, `noticeCategory: '市場公告'`, `companyOrIssuer: '臺灣證券交易所'`, `ticker: ''`）：
   - 主端點：`https://openapi.twse.com.tw/v1/news/newsList`（取前 `40` 筆，時間預設 `17:00:00 TST`）
   - 第 1 備援：`https://www.twse.com.tw/rwd/zh/news/newsList?response=json`（解析 `fields`/`data` 內 `<a href>`，取前 `40` 筆）
   - 第 2 備援：`https://www.twse.com.tw/zh/news/newsList`（解析 `a[href*="/news/newsDetail/"], table tr a[href]`，標題長度 `>= 6`，取前 `30` 筆）
4. **TWSE 處置與注意有價證券**（各取前 `60` 筆，時間預設 `18:00:00 TST`）：
   - 處置（`市場公告(處置)`）：`https://openapi.twse.com.tw/v1/announcement/punish` → 備援 `https://www.twse.com.tw/rwd/zh/announcement/punish?response=json`（Fallback URL `https://www.twse.com.tw/zh/announcement/punish.html`）
   - 注意（`市場公告(注意)`）：`https://openapi.twse.com.tw/v1/announcement/notice` → 備援 `https://www.twse.com.tw/rwd/zh/announcement/notice?response=json`（Fallback URL `https://www.twse.com.tw/zh/announcement/notice.html`）
5. **TPEx 處置與注意有價證券**（各取前 `60` 筆，時間預設 `18:00:00 TST`）：
   - 處置（`市場公告(處置)`）：`https://www.tpex.org.tw/openapi/v1/tpex_disposal_information`（Fallback URL `https://www.tpex.org.tw/zh-tw/announce/market/disposal.html`）
   - 注意（`市場公告(注意)`）：`https://www.tpex.org.tw/openapi/v1/tpex_trading_warning_information`（Fallback URL `https://www.tpex.org.tw/zh-tw/announce/market/attention.html`）
6. **MOPS HTML 最後備援**：依序請求 `https://mopsov.twse.com.tw/mops/web/t05sr01_1` 與 `https://mops.twse.com.tw/mops/web/t05sr01_1`，解析表格中欄位數 `>= 4`、含 `^\d{4,6}[A-Za-z]?$` 證券代號且主旨長度 `>= 6` 之列，時間預設 `15:00:00 TST`，取前 `60` 筆。
7. **民國年日期與時間轉換**：
   - `rocDateToIsoDate`：支援 `/` 或 `-` 分隔（年份 `< 1900` 加上 `1911`）、7 碼純數字 `YYYMMDD`（前 3 碼 `+ 1911`）、8 碼純數字 `YYYYMMDD`，驗證合法性後輸出 `YYYY-MM-DD`。
   - `parseTaipeiDateTimeMillis`：抽出純數字並正規化（`>= 6` 碼取前 6 碼 `HH:mm:ss`、`5` 碼左補 `'0'`、`4` 碼 `HH:mm:00`、`3` 碼左補 `'0'` 為 `HH:mm:00`、其餘固定 `'12:00:00'`），以 `Asia/Taipei` 轉為 epoch ms。
8. **台灣當日分組過濾 (`filterTaiwanNoticesToLatestDay`)**：將 `noticeCategory === '重大訊息'` 與 `noticeCategory !== '重大訊息'` 分成兩組，分別優先篩出 `Asia/Taipei` 今日 (`YYYY-MM-DD`) 資料；若該組今日為空，保留該組最大 `exchangeDateKey`（最新交易日）之資料，再合併回傳。

### 3.2 美國市場 (`marketRegion: 'NYSE' | 'NASDAQ'`, 時區 `America/New_York`, 標籤 `ET`)
1. **Nasdaq Trader 停牌與市場公告 RSS**：
   - 停牌通知：`https://www.nasdaqtrader.com/rss.aspx?feed=tradehalts`（讀取 `ndaq:IssueSymbol`, `ndaq:IssueName`, `ndaq:Market`, `ndaq:ReasonCode`, `ndaq:HaltDate`, `ndaq:HaltTime`, `ndaq:ResumptionDate`, `ndaq:ResumptionTradeTime`, `pubDate`, `link`；若 `ndaq:Market` 含 `'NYSE'`、`'ARCA'` 或 `'AMEX'` 則歸為 `NYSE`，否則歸為 `NASDAQ`）。
   - 市場／監理／系統公告：`https://www.nasdaqtrader.com/rss.aspx?feed=currentheadlines`（依 `<category>` 分類：含 `'Regulatory'` 設為 `'監理公告'`、含 `'System'` 設為 `'系統狀態'`、其餘設為 `'市場公告'`）。
2. **NYSE 停牌 CSV**：`https://www.nyse.com/api/trade-halts/current/download?format=csv`（若回應含 `<html` 標記，於 `NYSE` 狀態附註 `'NYSE直連: 網站動態驗證限制 (已由SEC/CTA補齊)'`）。
3. **SEC EDGAR Form 8-K（必須使用 `User-Agent: FinPulseExchangeTracker contact@finpulse.app`）**：
   - 公司代碼對照表（於 Node.js 記憶體快取 `24` 小時）：`https://www.sec.gov/files/company_tickers_exchange.json`，將 `cik` 補零至 10 碼並對應 `ticker`, `name`, `exchange`；僅保留 `exchange` 不分大小寫包含 `'nyse'` 或 `'nasdaq'` 之申報項目。
   - 最新 8-K Atom：`https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=8-K&count=60&output=atom`（標題移除 `'8-K/A -'`、`'8-K -'`、`(10碼CIK)`、`'(Filer)'`、`'(Subject)'`，設定 `noticeCategory: '8-K重訊'`）。
4. **美國當日過濾 (`filterToLatestDay`)**：針對 `NYSE` 與 `NASDAQ` 各自檢查美東時間 (`America/New_York`) 今日資料；若今日尚無資料，保留各市場最大 `exchangeDateKey` 該日所有公告。

### 3.3 停牌原因代碼翻譯表 (`translateHaltReason`)
| 代碼 | 繁體中文說明 | 代碼 | 繁體中文說明 |
| :--- | :--- | :--- | :--- |
| `T1` | `重大消息待公布` | `H4` | `未符合上市規範` |
| `T2` | `消息開始發布` | `H9` | `未按期申報財報` |
| `T3` | `消息發布與報價恢復` | `H10` | `SEC 勒令停牌` |
| `T5` | `單檔暫停(10%波動)` | `H11` | `監理機關關注` |
| `T6` | `異常波動暫停` | `LUDP` | `漲跌幅熔斷(LULD)` |
| `T8` | `ETF相關暫停` | `M` | `波動性暫停` |
| `T12` | `交易所要求補充說明` | `D` | `下市/撤銷掛牌` |
| `""` (空字串) | `交易所通知` | 未列於上表之代碼 | 直接顯示原代碼字串 |

### 3.4 SEC Form 8-K Item 標籤對照表 (`translateSec8kItems`，依序匹配最多取前 `2` 項並以 `'・'` 連接)
- `1.01`: `重大協議`
- `1.02`: `協議終止`
- `2.01`: `資產收購/處分`
- `2.02`: `營運財報`
- `2.03`: `重大財務義務`
- `3.01`: `下市/上市合規通知`
- `4.01` 或 `4.02`: `會計/財報重編`
- `5.02`: `高層/董事異動`
- `5.03`: `章程修訂`
- `5.07`: `股東會表決`
- `7.01`: `Reg FD 揭露`
- `8.01`: `重大事項`
- `9.01`: `附件財報`
