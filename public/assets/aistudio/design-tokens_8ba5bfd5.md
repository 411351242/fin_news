# 設計系統與視覺 Tokens (`src/styles/tokens.css`)

本專案採用「**Sapphire**」雙主題系統（預設為深暗模式 `dark`，支援於設定頁即時切換為明亮模式 `light`）。切換時透過 `document.documentElement.dataset.theme = themeMode` 更新 CSS 變數，並持久化於 `localStorage`。

---

## 1. 色彩變數定義 (`src/styles/tokens.css`)

```css
/* Default: Dark Mode (Charcoal #0C0E11 Base & Sapphire #5B9BFF Accents) */
:root,
[data-theme="dark"] {
  --bg: #0C0E11;
  --surface: #13161B;
  --surface-lowest: #090B0D;
  --surface-low: #12151A;
  --surface-container: #171B22;
  --surface-high: #1E232C;
  --surface-highest: #262C37;
  --surface-variant: #1D222B;
  --outline: #2E3440;
  --text-primary: #F2F4F7;
  --text-muted: #9BA3B0;

  --primary: #5B9BFF;
  --on-primary: #081B3A;
  --primary-container: #1B2D4B;
  --on-primary-container: #D6E6FF;

  --secondary: #E6A23C;
  --on-secondary: #331D00;
  --secondary-container: #2C2416;
  --on-secondary-container: #FDE68A;

  --tertiary: #38BDF8;
  --on-tertiary: #06283D;
  --tertiary-container: #152C3E;
  --on-tertiary-container: #BAE6FD;

  --bullish: #059669;
  --error: #F87171;
  --on-error: #450A0A;
  --error-container: #93000A;
  --on-error-container: #FFDAD6;
}

/* Light Mode (Paper #F4F5F7 Base & Indigo #1D4ED8 Accents) */
[data-theme="light"] {
  --bg: #F4F5F7;
  --surface: #FFFFFF;
  --surface-lowest: #FFFFFF;
  --surface-low: #F8F9FA;
  --surface-container: #F0F2F5;
  --surface-high: #E9ECF0;
  --surface-highest: #E1E5EB;
  --surface-variant: #EAECEF;
  --outline: #CED4DE;
  --text-primary: #111318;
  --text-muted: #525866;

  --primary: #1D4ED8;
  --on-primary: #FFFFFF;
  --primary-container: #DBEAFE;
  --on-primary-container: #1E3A8A;

  --secondary: #B45309;
  --on-secondary: #FFFFFF;
  --secondary-container: #FEF3C7;
  --on-secondary-container: #451A03;

  --tertiary: #0369A1;
  --on-tertiary: #FFFFFF;
  --tertiary-container: #E0F2FE;
  --on-tertiary-container: #0C4A6E;

  --bullish: #059669;
  --error: #DC2626;
  --on-error: #FFFFFF;
  --error-container: #FEE2E2;
  --on-error-container: #991B1B;
}
```

---

## 2. 字型家族與 12 級字級規範

於 `index.html` 引入 Google Fonts：`Plus Jakarta Sans` (400, 500, 600, 700)、`JetBrains Mono` (400, 500, 700)、`Newsreader` (400, 600, 700) 與 `Noto Sans TC` (400, 500, 600, 700)：

```css
:root {
  --font-sans: 'Plus Jakarta Sans', 'Noto Sans TC', -apple-system, BlinkMacSystemFont, sans-serif;
  --font-mono: 'JetBrains Mono', 'Noto Sans TC', ui-monospace, monospace;
  --font-serif: 'Newsreader', 'Noto Serif TC', Georgia, serif;
}
```

| Token 名稱 | Font Family | Font Weight | Font Size | Line Height | Letter Spacing | 備註 |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| `display-small` | `--font-sans` | `700` | `28px` | `36px` | `-0.3px` | 主展示標 |
| `headline-medium` | `--font-sans` | `700` | `22px` | `30px` | `0` | 閱讀器標題基準（可乘以 `readerFontScale`）、分頁主標題 |
| `headline-small` | `--font-sans` | `700` | `19px` | `26px` | `0` | 次級區段大標 |
| `title-large` | `--font-sans` | `700` | `18px` | `25px` | `0` | 頂列主標、彈窗標題 |
| `title-medium` | `--font-sans` | `600` | `15px` | `21px` | `0` | 新聞卡片標題、設定卡標題 |
| `title-small` | `--font-sans` | `600` | `13px` | `18px` | `0` | 交易所卡片標題、子區塊標題 |
| `body-large` | `--font-sans` | `400` | `15px` | `24px` | `0` | 閱讀器正文基準（可乘以 `readerFontScale`） |
| `body-medium` | `--font-sans` | `400` | `13px` | `19px` | `0` | 彈窗正文、詳細說明 |
| `body-small` | `--font-sans` | `400` | `12px` | `17px` | `0` | 新聞摘要、表單說明 |
| `label-large` | `--font-sans` | `600` | `13px` | `18px` | `0` | 主要按鈕標籤 |
| `label-medium` | `--font-mono` | `500` | `11px` | `15px` | `0` | `font-variant-numeric: tabular-nums` |
| `label-small` | `--font-mono` | `400` | `10px` | `14px` | `0` | 時間戳、徽章、計數標籤（`tabular-nums`） |

---

## 3. 圓角階梯、邊框狀態與無障礙尺寸

- **全域圓角階梯**：
  - `--radius-xs: 6px`（徽章、`TickerBadge`、`ExchangeBadge`、`CategoryBadge`）
  - `--radius-sm: 10px`（搜尋控制鈕、縮圖、小按鈕）
  - `--radius-md: 16px`（管理卡片、儀表板卡片、閱讀器封面圖）
  - `--radius-lg: 22px`（對話框外框）
  - `--radius-xl: 28px`（大型底部抽屜頂角）
  - **個別組件圓角**：新聞／交易所／來源卡片為 `14px`；搜尋輸入框為 `12px`；活躍篩選標籤為 `8px`；`命中內文` 微型徽章為 `4px`；媒體來源標籤為 `5px`。
- **卡片邊框**：
  - 一般卡片：`0.8px solid color-mix(in srgb, var(--outline) 35%, transparent)`
  - 命中關注清單卡片（`isInWatchlist === true` 或 `isWatched === true`）：`1.2px solid color-mix(in srgb, var(--secondary) 55%, transparent)`
  - 設定頁總覽儀表板卡：`0.9px solid color-mix(in srgb, var(--primary) 35%, transparent)`
- **已讀視覺降噪**：當 `article.isRead === true` 時，新聞卡片標題文字改為 `color-mix(in srgb, var(--text-primary) 65%, transparent)`，並移除標題列左側的 `7px` 未讀圓點。
- **最低互動尺寸**：所有按鈕、圖示按鈕、篩選晶片與可點擊卡片列之觸控／點擊熱區最小尺寸為 `48px × 48px`（設定 `min-width: 48px; min-height: 48px;`），並提供明確 `:focus-visible` `2px solid var(--primary)` 外框。
- **圖示規格**：統一由 `lucide-react` 引入，不得使用靜態位圖替代 UI 圖示。
- **響應式斷點**：
  - `viewportWidth < 600px`：底部固定顯示 `NavigationBar`（高度 `64px`）。
  - `viewportWidth >= 600px`：左側固定顯示 `NavigationRail`（寬度 `80px`），右側內容容器設定 `max-width: 1100px; margin: 0 auto; width: 100%;`。
  - 當目前路由匹配 `/article/:id` 時，隱藏導覽列（`NavigationBar` 與 `NavigationRail`）。
