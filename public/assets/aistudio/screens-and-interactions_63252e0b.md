# 頁面規格、搜尋篩選引擎與互動細節 (`src/App.tsx`, `src/lib/searchFilter.ts`, `src/components/*`)

---

## 0. 全域導覽殼層與對話框 (`src/App.tsx`)

- **4 大主分頁導覽列**：
  1. 路由 `/` — 標籤 `新聞總覽` — `lucide-react` 圖示 `Newspaper`
  2. 路由 `/exchanges` — 標籤 `交易所公告` — `lucide-react` 圖示 `Landmark`
  3. 路由 `/sources` — 標籤 `新聞來源` — `lucide-react` 圖示 `SlidersHorizontal`
  4. 路由 `/settings` — 標籤 `設定` — `lucide-react` 圖示 `Settings`
- **導覽列顯示規則**：
  - `viewportWidth < 600px`：顯示底部 `NavigationBar`（高度 `64px`，4 個項目均分寬度）。
  - `viewportWidth >= 600px`：顯示左側 `NavigationRail`（寬度 `80px`），右側主區域設定 `max-width: 1100px; margin: 0 auto;`。
  - 當目前路由為 `/article/:id` 時隱藏導覽列。
- **全域通知條 (`Snackbar`)**：位於螢幕底部（有底部導覽列時置於導覽列上方 `8px`），自動顯示 `3_500ms` 後消失。
- **解除收藏確認對話框**：任何畫面對 `isBookmarked === true` 的文章點擊取消收藏時，開啟確認對話框：
  - 標題：`解除收藏`
  - 內文：`解除收藏「${article.title}」後將移回「新聞暫存」，未來將隨前兩次開啟網頁的生命週期自動釋出。`
  - 操作鈕：`確認解除`（紅底 `--error`）與 `取消`。

---

## 1. SearchFilterEngine 搜尋解析與比對引擎 (`src/lib/searchFilter.ts`)

### 1.1 查詢字串解析 (`parseQuery(rawQuery)`)
1. 執行 `rawQuery.trim()`；若為空字串，回傳 `{ raw: rawQuery, includedTerms: [], excludedTerms: [], isActive: false }`。
2. 以正規式 `/\s+/` 切分為 token 陣列並濾除空字串：
   - 若 token 以 `'-'` 開頭且 `token.length > 1`：去掉開頭 `'-'` 加入 `excludedTerms`（去重）。
   - 若 token 不等於 `'-'`：加入 `includedTerms`（去重，同時作為標題高亮用 `highlightTerms`）。
3. `isActive = includedTerms.length > 0 || excludedTerms.length > 0`。

### 1.2 文章比對 (`matchesArticle(article, query, scope, sessionFullContent?)`)
- 若 `!query.isActive` 回傳 `true`。
- 依 `scope` 決定比對欄位陣列：
  - `'TITLE_ONLY'`：`[article.title]`
  - `'ALL_CONTENT'`：`[article.title, article.summary, article.sourceName, article.sourceCategory, sessionFullContent ?? '']`
- 條件 1（排除詞）：`query.excludedTerms` 內任一詞彙不得出現在任一欄位中（轉小寫 `toLowerCase().includes()`）。
- 條件 2（包含詞）：`query.includedTerms` 內**每一個**詞彙皆須至少命中一個欄位（`AND` 邏輯，不分大小寫）。

### 1.3 命中內文提示 (`resolveSearchMatchHint(article, query, scope, sessionFullContent?)`)
- 若 `query.includedTerms.length === 0 || scope === 'TITLE_ONLY'` 回傳 `null`。
- 若 `query.includedTerms` 全數皆能命中 `[article.title, article.summary, article.sourceName]` 回傳 `null`。
- 若有任何詞彙命中 `sessionFullContent`，回傳 `'命中內文'`；否則回傳 `null`。

### 1.4 交易所公告比對 (`matchesExchangeNotice(notice, query)`)
- 比對欄位：`[notice.ticker, notice.companyOrIssuer, notice.exchangeCode, notice.exchangeName, notice.title, notice.detail, notice.noticeCategory]`。
- 套用與 1.2 相同之 `excludedTerms` 全數排除與 `includedTerms` 全數命中邏輯。

---

## 2. Tab 1：新聞總覽 (`src/components/FeedView.tsx`, 路由 `/`)

### 2.1 置頂頁首 (`Masthead`)
- **內距**：`padding: 8px 14px`，背景 `--surface`。
- **左側**：
  - 主標題：`財經快報 FinPulse`（`title-large`, 單行省略）
  - 副標題（`label-small`, `--text-muted`）：若 `lastCrawlTimestamp > 0` 顯示 `${formatRelativeTime(lastCrawlTimestamp)} ・ ${filteredCount}/${totalCount} 則`；否則顯示 `尚未同步`。
- **右側按鈕列（間距 `6px`）**：
  1. **快捷搜尋鈕**（圓角 `10px`, 圖示 `Search` `18px`, 最小點擊區 `48px × 48px`）：點擊將 `isHeaderExpanded` 設為 `true` 並聚焦至搜尋輸入框。當 `!isHeaderExpanded && searchQuery.trim() !== ''` 時使用 `--secondary-container` 底色與 `--on-secondary-container` 圖示色；否則使用 `color-mix(in srgb, var(--surface-variant) 70%, transparent)`。
  2. **篩選展開／收合鈕**（圓角 `10px`, 圖示 `SlidersHorizontal` `16px` + 文字 + `ChevronUp`/`ChevronDown` `16px`）：`isHeaderExpanded` 預設為 **`false`**。文字狀態：`isHeaderExpanded === true` 顯示 `收合`；`advancedFilterCount > 0` 顯示 `篩選 ${advancedFilterCount}`（底色轉 `--secondary-container`）；其餘顯示 `篩選`。其中 `advancedFilterCount = (searchQuery.trim() ? 1 : 0) + selectedKeywords.length + selectedSourceIds.length + selectedCategories.length`。
  3. **更新按鈕**（圓角 `10px`, `padding: 8px 12px`）：線上且待機顯示 `RefreshCw` `16px` + `更新`；爬取中禁用並顯示 Spinner `15px` + `爬取中`（下方顯示 `4px` 圓角不定進度條）；離線禁用並顯示 `CloudOff` `16px` + `離線`。
- **捲動自動收合**：監聽列表捲動，當垂直捲動距離向下增加 **`> 36px`** 且 `isHeaderExpanded === true` 時，清除搜尋框焦點並將 `isHeaderExpanded` 設為 `false`。

### 2.2 單列快速模式條（常駐顯示，水平捲動，間距 `6px`）
1. `全部新聞 (${totalCount})`：當 `filterMode === 'ALL' && !unreadOnly && selectedKeywords.length === 0` 時選中；點擊重設 `filterMode = 'ALL'`、`unreadOnly = false`、`selectedKeywords = []`。
2. `僅未讀 (${unreadCount})`：切換 `unreadOnly` 布林狀態；選中時顯示 `Check` `15px` 圖示並套用 `--primary-container`，未選中顯示 `Mail` `15px`。
3. `關注追蹤 (${watchlistMatchedCount})`：切換 `filterMode` 為 `'WATCHLIST'`（再點一次回 `'ALL'`）；圖示 `Star` `15px`，選中套用 `--secondary-container`。
4. `已收藏 (${bookmarkedCount})`：切換 `filterMode` 為 `'BOOKMARKED'`（再點一次回 `'ALL'`）；圖示 `Bookmark` `15px`。
5. `全部已讀 (${visibleUnreadCount})`：僅在 `visibleUnreadCount > 0` 時顯示（圖示 `CheckCheck` `15px`）；點擊將**目前篩選結果中所有 `!isRead` 文章**設為 `isRead = true` 並觸發 Snackbar：`已將 ${count} 篇新聞標為已讀`。

### 2.3 活躍篩選摘要列 (`active_filters_bar`)
當 `activeFilterCount > 0` 時展開（`margin-top: 6px`，水平捲動，間距 `6px`）：
- 固定第一顆：`--error-container`（`70%` 不透明度）底色、`--on-error-container` 文字、`X` `12px` 圖示之 `清除全部` 按鈕，點擊清空 `searchQuery`、`unreadOnly`、`filterMode`、`selectedKeywords`、`keywordMatchMode`、`selectedSourceIds`、`selectedCategories`。
- 接續列出可點擊移除之 `--secondary-container`（`78%` 不透明度）標籤：`搜尋:${query}`（若 `TITLE_ONLY` 附加 `·僅標題`）、`僅未讀`、模式標籤（`關注追蹤` / `已收藏` / `新聞暫存`）、各 `分類:${cat}`、各來源名稱、多選關鍵字匹配切換膠囊（`selectedKeywords.length >= 2` 時顯示，底色 `--primary-container` 75% 不透明度，文字 `任一符合` 或 `同時包含`）、各 `#${kw}`。

### 2.4 可收合進階搜尋與多選面板 (`isHeaderExpanded === true`)
1. **搜尋輸入框**：圓角 `12px`，placeholder `搜尋標題與內文（空白=多詞，-詞=排除）`，左側 `Search` `18px`，非空時右側顯示清除 `X` 按鈕。
2. **搜尋範圍列**：左側 `搜尋範圍` + 兩顆範圍晶片 `標題與內文` (`ALL_CONTENT`)、`僅搜標題` (`TITLE_ONLY`)；右側在 `searchQuery.trim() !== ''` 時顯示 `--primary` 色之 `命中 ${items.length} 則`。
3. **多選關鍵字列（水平捲動，間距 `6px`）**：
   - `selectedKeywords.length >= 1` 時顯示 `全部關鍵字` 清空晶片。
   - `selectedKeywords.length >= 2` 時顯示 `匹配：${keywordMatchMode === 'ANY' ? '任一符合' : '同時包含'}` 切換晶片。
   - 所有 `preferences.keywords` 顯示 `#${kw} (${keywordCounts[kw] ?? 0})`，支援複選切換，選中時左側顯示 `Check` `15px`。
   - 最後一顆為 `+ 追蹤詞`，點擊開啟「新增追蹤關鍵字」對話框（標題 `新增追蹤關鍵字`，placeholder `關鍵字（如：NVDA、降息）`，按鈕 `加入追蹤` / `取消`）。
4. **多選分類列（水平捲動，間距 `6px`）**：
   - 固定 5 顆：`全部`、`歐美市場`、`亞洲財經`、`總經快訊`、`自訂來源`（圓角 `8px`, `padding: 5px 10px`）。
   - 支援複選；點擊 `全部` 清空 `selectedCategories`；切換特定分類時，同步將 `selectedSourceIds` 過濾為僅保留仍屬於新分類交集之來源 ID。
5. **多選來源列（水平捲動，間距 `6px`）**：
   - 顯示 `全部來源`（`Globe` `15px`）+ 依文章篇數降序排列之可用來源 `${src.name} (${src.count})`（僅納入 `isEnabled || count > 0` 且符合已選分類之來源），支援複選。

### 2.5 離線提示、空狀態與新聞卡片 (`NewsArticleCard`)
- **離線橫幅**：`!navigator.onLine` 時顯示 `--secondary-container` 橫幅：`離線模式・目前僅可瀏覽已暫存的新聞標題與摘要`。
- **自適應網格**：`display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 8px 10px; padding: 10px 12px;`。
- **空狀態**：
  - 爬取中：`正在同步新聞…`
  - 有啟用篩選但 0 筆：`沒有符合條件的新聞` + `重設篩選` 按鈕
  - 完全無新聞：`尚未有新聞資料` + `立即爬取` 按鈕
- **新聞卡片 (`NewsArticleCard`)**：
  - 圓角 `14px`，內距 `10px 12px`，表面 `--surface`。
  - **頂列**：左側依序為 `7px` `--primary` 未讀圓點（`!article.isRead` 時顯示）、`sourceName` 標籤（圓角 `5px`, `--primary-container` 70% 不透明度）、`formatRelativeTime(article.publishedAt)`；右側兩顆 `IconButton`（圖示 `18px`、互動點擊區 `48px × 48px`）：已讀／未讀切換（`!article.isRead` 顯示 `MailOpen`、`isRead` 顯示 `Mail`）與收藏切換（`Bookmark` 圖示；`isBookmarked === true` 套用 `color: var(--secondary); fill: var(--secondary);`，`false` 套用 `color: var(--text-muted); fill: none;`）。
  - **內容列**：左側欄顯示最多 2 行標題（對 `matchedKeywords` 與 `highlightTerms` 去重並以 `--secondary-container` + `--on-secondary-container` + `font-weight: 700` 高亮）、選配 `searchMatchHint` 徽章（`命中內文`）、最多 2 行 `summary`；若 `article.imageUrl` 非空，右側顯示 `68px × 68px` 圓角 `10px` 圖片（`object-fit: cover; loading="lazy"; referrerPolicy="no-referrer"`，載入失敗時隱藏圖片元素）。
  - **關注底列**：當 `isInWatchlist === true` 時於底部水平列顯示：`isWatchedSource` 顯示 `--primary-container` 底色 `★ 關注來源`，每個命中關鍵字顯示 `--secondary-container` 底色 `★ ${kw}`。

---

## 3. 文章線上閱讀器 (`src/components/ReaderView.tsx`, 路由 `/article/:id`)

### 3.1 載入與狀態流程
1. 進入 `/article/:id` 時立即將該文章 `isRead` 更新為 `true`。
2. 優先渲染 `article.title`、`article.summary` 與 `article.imageUrl`。
3. 若該文章尚未於本工作階段快取正文且 `navigator.onLine === true`，背景呼叫 `GET /api/article/extract?url=...`：
   - 成功：寫入工作階段記憶體 `Map<articleId, { fullText, imageUrl }>`，畫面切換顯示 `fullText` 段落與新封面圖（`transientImageUrl || article.imageUrl`）。
   - 失敗或離線：維持顯示 `article.summary`，文末顯示 `--surface-variant`（`65%` 不透明度）圓角 `12px` 提示框：`僅顯示摘要（${extractionError}）`。

### 3.2 頂部工具列與互動控制
- **左側**：返回鈕（`ArrowLeft`, 返回原分頁並恢復原列表）+ `article.sourceName`（空則顯示 `財經報導`）+ 列表位置徽章（若該文位於目前篩選後 `feedState.items` 中，顯示 `${index + 1} / ${items.length}`，圓角 `6px`）。
- **右側操作列**：
  1. **字體調整鈕**（圖示 `ALargeSmall`）：切換展開頂部滑動字體列 `ReaderFontSizeBar`，提供 4 顆預設晶片：`小` (`0.9`)、`標準` (`1.0`)、`大` (`1.15`)、`特大` (`1.3`)，選中判斷為 `Math.abs(fontScale - preset) < 0.04`，點擊立即調整字級並寫入 `readerFontScale`。
  2. **收藏鈕**：點擊觸發收藏或「解除收藏」確認彈窗。
  3. **分享鈕**：支援 `navigator.share` 時呼叫 `navigator.share({ title: article.title, text: "${article.title}\n${article.url}", url: article.url })`；不支援時呼叫 `navigator.clipboard.writeText("${article.title}\n${article.url}")` 並顯示 Snackbar `已複製新聞連結`。
- **上一篇 / 下一篇切換**：
  - 依目前篩選結果 `feedState.items` 計算 `previousArticleId`（`index > 0 ? items[index - 1].id : null`）與 `nextArticleId`（`index < items.length - 1 ? items[index + 1].id : null`）。
  - 提供視覺導覽鈕（桌機並監聽 `ArrowLeft` / `ArrowRight` 鍵盤事件，排除焦點在輸入框時）；觸控裝置支援水平拖曳手勢（拖曳位移超過 `20px` 顯示浮動方向提示膠囊 `上一篇` / `已是最前一篇` / `下一篇` / `已是最後一篇`，放開超過 `88px` 切換文章，最大視覺位移 `160px * 0.35`）。

### 3.3 內文排版結構（內距 `12px 18px`）
1. 狀態列：`sourceCategory` 膠囊（`--primary-container`）+ `yyyy/MM/dd HH:mm`（`Asia/Taipei`）時間 +（離線時）`離線摘要模式` 徽章（`--secondary-container`）。
2. 標題：`headline-medium` 字級與行高乘以 `readerFontScale`。
3. 命中關鍵字標籤列：`★ ${kw}`（依標題、摘要與目前顯示內文動態比對 `preferences.keywords`）。
4. 封面圖（若有）：寬 `100%`、高 `200px`、圓角 `16px`、`object-fit: cover`。
5. 正文：`body-large` 字級與行高乘以 `readerFontScale`，依 `\n\n` 分段呈現。
6. 摘要提示框（若有 `extractionError`）。
7. 底部滿寬外框連結按鈕（圓角 `12px`, `min-height: 48px`）：`瀏覽器開啟原文`（`<a href={article.url} target="_blank" rel="noopener noreferrer">`）。

---

## 4. Tab 2：交易所公告 (`src/components/ExchangeView.tsx`, 路由 `/exchanges`)

- **自動初始化**：首次進入 `/exchanges` 若 `notices.length === 0` 且 `navigator.onLine === true`，自動執行一次靜默 `syncExchangeNoticesNow()`。
- **置頂頁首**：
  - 左側：`Landmark` `22px`（`--primary`）+ `交易所公告`（`title-large`）。
  - 右側：快捷搜尋鈕（`Search` `18px`，展開面板並聚焦搜尋欄）、篩選展開鈕（預設 `isHeaderExpanded = false`，顯示 `篩選` / `篩選 ${activeFilterCount}` / `收合`）、`同步當日`（同步中顯示 Spinner + `同步中`，離線顯示 `離線`）。
  - 列表向下捲動 **`> 36px`** 且 `isHeaderExpanded === true` 時自動收合。
- **收合時單列快選區 (`!isHeaderExpanded`)**：水平捲動複選 `FilterChip`：`全部 (${totalCount})`、`台灣 TWSE (${twCount})`、`紐約 NYSE (${nyseCount})`、`那斯達克 (${nasdaqCount})`。點擊 `全部` 清空 `selectedRegions`；點擊單一市場切換選中狀態。
- **活躍篩選摘要列**：當 `searchQuery` 非空或 `selectedRegions` / `selectedCategories` 非空時顯示 `清除全部` 與各項可移除標籤。
- **展開篩選面板 (`isHeaderExpanded === true`)**：
  1. **4 格交易所看板（支援複選）**：`全部`（副標 `當日彙整`）、`台灣 TWSE`（主色 `--primary`，顯示最新交易日後 5 碼如 `12-03`）、`紐約 NYSE`（第三色 `--tertiary`）、`那斯達克`（次要色 `--secondary`）。選中邊框 `1.2px solid accent`，未選中 `0.7px solid outline (30%)`。
  2. **搜尋輸入框**：placeholder `搜尋代碼、公司或公告（空白=多詞，-詞=排除）…`，套用 `SearchFilterEngine.matchesExchangeNotice`，並於公告卡片標題高亮 `highlightTerms`。
  3. **多選公告類型晶片**：`全部類型`、`市場/停牌公告`（`noticeCategory !== '重大訊息' && noticeCategory !== '8-K重訊'`）、`公司重大訊息`（`noticeCategory === '重大訊息' || noticeCategory === '8-K重訊'`）。
  4. **端點狀態註記條**：當 `statuses` 有非空 `statusNote` 時，以 `--surface-variant` 顯示 `${status.label}: ${status.statusNote}`（以 `' | '` 串接）。
- **公告卡片與詳情 Modal**：
  - 卡片（圓角 `14px`, 內距 `12px`）：頂列顯示 `ExchangeBadge`（`TW` `--primary-container`、`NYSE` `--tertiary-container`、`NASDAQ` `--secondary-container`）、`CategoryBadge`（當含 `'停牌'` 或 `'處置'` 時採 `--error` 14% 透明底與 `--error` 文字）、`TickerBadge`（若有代碼）與右側 `localTimeLabel`；中段為最多 2 行高亮標題、`companyOrIssuer` + `台時 ${formatTaipeiShort(publishedAt)}`；若 `detail !== title` 顯示最多 2 行 `detail`。
  - 點擊卡片開啟詳情 Modal：顯示徽章群、完整標題、資訊匣（`發行／公司`、`交易所日期：${exchangeDateKey}（當地 ${localTimeLabel}）`、`台灣時間：${yyyy/MM/dd HH:mm}`）、完整 `detail` 與滿寬 `開啟官方原始公告` 外部連結按鈕（`target="_blank" rel="noopener noreferrer"`）。

---

## 5. Tab 3：新聞來源 (`src/components/SourcesView.tsx`, 路由 `/sources`)

- **頁首**：`新聞來源`（`headline-medium`）。
- **關注清單卡片**（圓角 `16px`, 內距 `14px`）：
  - 標題：`關注清單（關鍵字 ${keywords.length}・來源 ${watchedSources.length}）`
  - 輸入列：輸入框 label `關鍵字（如：台積電、降息）` + `新增` 按鈕（空白時忽略）。
  - 已加入關鍵字晶片：`#${kw} (${keywordCounts[kw] ?? 0})`，點擊刪除並同步從 `selectedKeywords` 移除。
  - **推薦標籤**（固定 8 個詞，自動隱藏已加入項目）：`['0050', '輝達', '降息', '航運', '蘋果', '比特幣', '台幣', '黃金']`，點擊直接加入。
  - **關注媒體來源 (`${watchedSources.length}`)**：顯示已加星號來源晶片，點擊取消關注。
- **新聞來源管理區 (`新聞來源 (${enabledCount}/${sources.length})`)**：
  - 操作按鈕列：`新增來源`、`還原預設`、`全部開啟`（全啟用時禁用）、`全部關閉`（全停用時禁用）。
  - **來源卡片**（圓角 `14px`, 內距 `10px 12px`）：左側 `Rss` `18px` 圖示、名稱、分類膠囊、Feed URL、啟用 Switch；狀態列（`上次抓取 ${lastArticleCount} 篇 ・ ${formatRelativeTime(lastCrawledAt)}` / `異常：${lastError}` / `等待同步` / `已停用`）；右側 3 顆操作鈕（最小點擊區 `48px × 48px`）：關注星號（`Star` `18px`，已關注時 `color: var(--secondary); fill: var(--secondary);`，未關注時 `color: var(--text-muted); fill: none;`）、編輯表單 Modal（`Pencil` `18px`）、刪除確認 Modal（`Trash2` `18px`）。
  - **來源表單 Modal 驗證**：標題 `新增新聞來源`（或 `編輯新聞來源`），欄位包含 `來源名稱`、`Feed URL (RSS / JSON / 網頁)`、`分類（選填，留空為自訂來源）`，按鈕 `儲存` / `取消`；驗證 `name.trim()` 非空且 `url.trim()` 以 `http://` 或 `https://` 開頭；新增來源 ID 固定為 `custom_${sha256Hex24(cleanUrl)}`。
  - **刪除來源確認 Modal**：內文 `確定刪除「${source.name}」？相關暫存新聞將一併移除（已收藏文章會保留）。`；確認後刪除來源、刪除該來源所有 `isBookmarked === false` 文章，並從 `watchedSourceIds` 與 `selectedSourceIds` 移除。
  - **頁尾按鈕**：滿寬 `立即爬取最新新聞`（觸發 `crawlNewsNow()` 並導向 `/`）。

---

## 6. Tab 4：設定 (`src/components/SettingsView.tsx`, 路由 `/settings`)

- **頁首**：`設定`（`headline-medium`）+ `展開全部 / 全部收合` 切換鈕（同步展開或收合「新聞暫存」與「收藏新聞管理」兩張卡片）+ 連線狀態膠囊（圓角 `16px`，`7px` 圓點，`已連線` / `離線模式`）。
- **顯示風格卡片 (`AppearanceSettingsCard`)**：
  - 左側：`Palette` `20px` + `顯示風格`。
  - 右側滑動膠囊開關（外框 `112px × 48px`, 圓角 `24px`, `padding: 4px`；滑塊 `52px × 40px`, 圓角 `20px`, 背景 `--primary`，`light` 時 `translateX(0px)`、`dark` 時 `translateX(52px)`；左側 `Sun` `20px`、右側 `Moon` `20px`）。
- **暫存與收藏佔比儀表板**：
  - 標題 `資料暫存佔比` + 右側總容量 `formatByteSize(totalBytes)`。
  - 雙區段佔比條（高度 `10px`, 圓角 `6px`, 區段間隙 `2px`）：`--primary`（暫存）與 `--secondary`（收藏）。
  - 2 格統計卡片（點擊皆導向 `/`，並套用對應篩選模式）：
    1. **暫存**：顯示佔比 `%`、`formatByteSize(cacheBytes)` 與 `${cacheOnlyArticles} 篇・公告 ${exchangeNoticesCount}`；點擊設 `filterMode = 'CACHE_ONLY'`。
    2. **收藏**：顯示佔比 `%`、`formatByteSize(bookmarksBytes)` 與 `${bookmarkedArticles} 篇`；點擊設 `filterMode = 'BOOKMARKED'`。
- **新聞暫存管理卡（預設收合）**：
  - 標頭徽章：`${cacheOnlyArticles} 篇 · ${formatByteSize(cacheBytes)}`。
  - `清除新聞暫存` 按鈕：有任一暫存新聞或公告時啟用；點擊開啟確認對話框，確認後刪除所有 `isBookmarked === false` 文章與全數 `exchange_notices`。
  - **爬蟲單一來源上限**：顯示目前 `${maxArticlesPerSource}篇`，提供快速晶片 `[5, 10, 20, 50]` 與自訂數字輸入框（最長 4 碼、驗證整數範圍 `5–500`，錯誤提示 `請輸入 5 至 500 之間的整數`）+ `確認` 按鈕。
- **收藏新聞管理卡（預設收合）**：
  - 標頭徽章：`${bookmarkedArticles} 篇 · ${formatByteSize(bookmarksBytes)}`。
  - `查看已收藏新聞` 按鈕（導向 `/` 並設 `filterMode = 'BOOKMARKED'`）與 `清除收藏` 按鈕（無收藏時禁用）。
  - 清除收藏確認對話框含勾選框（預設勾選 `true`）：`同時刪除已取消收藏的文章資料`（若未勾選，僅將 `isBookmarked` 重設為 `false` 移回暫存；若勾選，則一併自 IndexedDB 刪除）。
- **自動更新頻率卡**：
  - 標題 `網頁自動更新` + 4 顆單選晶片：`0`（`不更新`）、`6`（`每6時`）、`12`（`每12時`）、`24`（`每24時`）。
  - 狀態預覽盒（圓角 `10px`, `padding: 8px 10px`）：
    - `下次自動更新：...`（`autoCrawlIntervalHours === 0` 顯示 `已設為不自動更新`；`lastCrawlTimestamp === 0` 顯示 `立即（尚未首次爬取）`；其餘顯示 `lastCrawlTimestamp + autoCrawlIntervalHours * 3_600_000` 之 `yyyy/MM/dd HH:mm` (`Asia/Taipei`) 時間）
    - 底列三欄資訊：`來源 ${enabledSourcesCount} 個`、`關鍵字 ${keywords.length}・來源關注 ${watchedSourceIds.length}`、最後爬取時間（`formatRelativeTime(lastCrawlTimestamp)` 或 `未爬取`）。
