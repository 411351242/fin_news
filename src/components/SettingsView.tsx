import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Database,
  Moon,
  Palette,
  Sun,
  Trash2,
} from 'lucide-react';
import { useFinPulseStore } from '../hooks/useFinPulseStore.tsx';
import {
  formatByteSize,
  formatRelativeTime,
  formatTaipeiDateTime,
} from '../lib/formatters.ts';

const PRESET_ARTICLE_LIMITS = [5, 10, 20, 50] as const;
const CRAWL_INTERVAL_OPTIONS: Array<{ hours: 0 | 6 | 12 | 24; label: string }> = [
  { hours: 0, label: '不更新' },
  { hours: 6, label: '每6時' },
  { hours: 12, label: '每12時' },
  { hours: 24, label: '每24時' },
];

export const SettingsView: React.FC = () => {
  const navigate = useNavigate();
  const {
    isOnline,
    preferences,
    sources,
    storageStats,
    setThemeMode,
    setFilterMode,
    setMaxArticlesPerSource,
    setAutoCrawlIntervalHours,
    clearNewsCacheOnly,
    clearBookmarksAction,
  } = useFinPulseStore();

  const [isCacheExpanded, setIsCacheExpanded] = useState(false);
  const [isBookmarksExpanded, setIsBookmarksExpanded] = useState(false);
  const [customLimitInput, setCustomLimitInput] = useState(
    String(preferences.maxArticlesPerSource),
  );
  const [limitError, setLimitError] = useState<string | null>(null);

  const [isClearCacheOpen, setIsClearCacheOpen] = useState(false);
  const [isClearBookmarksOpen, setIsClearBookmarksOpen] = useState(false);
  const [deleteBookmarkedRecords, setDeleteBookmarkedRecords] = useState(true);

  const bothExpanded = isCacheExpanded && isBookmarksExpanded;
  const toggleExpandAll = () => {
    const next = !bothExpanded;
    setIsCacheExpanded(next);
    setIsBookmarksExpanded(next);
  };

  const cachePercent =
    storageStats.totalBytes > 0
      ? Math.round((storageStats.cacheBytes / storageStats.totalBytes) * 100)
      : 0;
  const bookmarksPercent =
    storageStats.totalBytes > 0 ? Math.max(0, 100 - cachePercent) : 0;

  const enabledSourcesCount = sources.filter((s) => s.isEnabled).length;

  const handleLimitSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(customLimitInput.trim());
    if (!Number.isInteger(parsed) || parsed < 5 || parsed > 500) {
      setLimitError('請輸入 5 至 500 之間的整數');
      return;
    }
    setLimitError(null);
    void setMaxArticlesPerSource(parsed);
  };

  const nextAutoUpdateLabel = (() => {
    if (preferences.autoCrawlIntervalHours === 0) return '已設為不自動更新';
    if (preferences.lastCrawlTimestamp === 0) return '立即（尚未首次爬取）';
    const nextMs =
      preferences.lastCrawlTimestamp + preferences.autoCrawlIntervalHours * 3_600_000;
    return `${formatTaipeiDateTime(nextMs)} TST`;
  })();

  return (
    <div className="space-y-3.5 px-3 py-4 pb-8">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="headline-medium" style={{ color: 'var(--text-primary)' }}>
          設定
        </h1>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleExpandAll}
            className="label-large min-h-[42px] whitespace-nowrap rounded-[10px] px-3"
            style={{
              backgroundColor: 'var(--surface-container)',
              color: 'var(--text-primary)',
            }}
          >
            {bothExpanded ? '全部收合' : '展開全部'}
          </button>

          <div
            className="label-medium inline-flex min-h-[36px] items-center gap-1.5 rounded-[16px] px-3"
            style={{
              backgroundColor: 'var(--surface-container)',
              color: isOnline ? 'var(--bullish)' : 'var(--secondary)',
            }}
          >
            <span
              className="h-[7px] w-[7px] rounded-full"
              style={{
                backgroundColor: isOnline ? 'var(--bullish)' : 'var(--secondary)',
              }}
            />
            <span>{isOnline ? '已連線' : '離線模式'}</span>
          </div>
        </div>
      </div>

      {/* Appearance Settings Card */}
      <section
        className="flex items-center justify-between gap-3 rounded-[16px] p-4"
        style={{
          backgroundColor: 'var(--surface)',
          border: '0.8px solid color-mix(in srgb, var(--outline) 35%, transparent)',
        }}
      >
        <div className="flex items-center gap-2.5">
          <Palette size={20} style={{ color: 'var(--primary)' }} />
          <span className="title-medium" style={{ color: 'var(--text-primary)' }}>
            顯示風格
          </span>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={preferences.themeMode === 'dark'}
          aria-label="切換明亮或深暗顯示風格"
          onClick={() =>
            setThemeMode(preferences.themeMode === 'dark' ? 'light' : 'dark')
          }
          className="relative flex h-[48px] w-[112px] shrink-0 items-center rounded-[24px] p-[4px] transition-colors"
          style={{
            backgroundColor: 'var(--surface-container)',
            border: '0.8px solid color-mix(in srgb, var(--outline) 45%, transparent)',
          }}
        >
          <span
            className="absolute left-[4px] top-[4px] h-[40px] w-[52px] rounded-[20px] transition-transform duration-200"
            style={{
              backgroundColor: 'var(--primary)',
              transform:
                preferences.themeMode === 'light'
                  ? 'translateX(0px)'
                  : 'translateX(52px)',
            }}
          />
          <span
            className="relative z-10 flex h-full w-[52px] items-center justify-center"
            style={{
              color:
                preferences.themeMode === 'light'
                  ? 'var(--on-primary)'
                  : 'var(--text-muted)',
            }}
          >
            <Sun size={20} />
          </span>
          <span
            className="relative z-10 flex h-full w-[52px] items-center justify-center"
            style={{
              color:
                preferences.themeMode === 'dark'
                  ? 'var(--on-primary)'
                  : 'var(--text-muted)',
            }}
          >
            <Moon size={20} />
          </span>
        </button>
      </section>

      {/* Storage Overview Dashboard */}
      <section
        className="rounded-[16px] p-4"
        style={{
          backgroundColor: 'var(--surface)',
          border: '0.9px solid color-mix(in srgb, var(--primary) 35%, transparent)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="title-medium" style={{ color: 'var(--text-primary)' }}>
            資料暫存佔比
          </h2>
          <span className="label-large" style={{ color: 'var(--primary)' }}>
            {formatByteSize(storageStats.totalBytes)}
          </span>
        </div>

        {/* Two-Segment Storage Bar */}
        <div
          className="mt-3 flex h-[10px] w-full gap-[2px] overflow-hidden rounded-[6px]"
          style={{ backgroundColor: 'var(--surface-container)' }}
        >
          {storageStats.cacheBytes > 0 && (
            <div
              style={{
                width: `${cachePercent}%`,
                backgroundColor: 'var(--primary)',
              }}
            />
          )}
          {storageStats.bookmarksBytes > 0 && (
            <div
              style={{
                width: `${bookmarksPercent}%`,
                backgroundColor: 'var(--secondary)',
              }}
            />
          )}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              setFilterMode('CACHE_ONLY');
              navigate('/');
            }}
            className="flex min-h-[76px] flex-col items-start justify-between rounded-[12px] p-3 text-left transition-colors"
            style={{ backgroundColor: 'var(--surface-container)' }}
          >
            <div className="flex w-full items-center justify-between">
              <span className="title-small" style={{ color: 'var(--primary)' }}>
                暫存
              </span>
              <span className="label-small" style={{ color: 'var(--text-muted)' }}>
                {cachePercent}%
              </span>
            </div>
            <span className="label-large" style={{ color: 'var(--text-primary)' }}>
              {formatByteSize(storageStats.cacheBytes)}
            </span>
            <span className="label-small" style={{ color: 'var(--text-muted)' }}>
              {storageStats.cacheOnlyArticles} 篇・公告 {storageStats.exchangeNoticesCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFilterMode('BOOKMARKED');
              navigate('/');
            }}
            className="flex min-h-[76px] flex-col items-start justify-between rounded-[12px] p-3 text-left transition-colors"
            style={{ backgroundColor: 'var(--surface-container)' }}
          >
            <div className="flex w-full items-center justify-between">
              <span className="title-small" style={{ color: 'var(--secondary)' }}>
                收藏
              </span>
              <span className="label-small" style={{ color: 'var(--text-muted)' }}>
                {bookmarksPercent}%
              </span>
            </div>
            <span className="label-large" style={{ color: 'var(--text-primary)' }}>
              {formatByteSize(storageStats.bookmarksBytes)}
            </span>
            <span className="label-small" style={{ color: 'var(--text-muted)' }}>
              {storageStats.bookmarkedArticles} 篇
            </span>
          </button>
        </div>
      </section>

      {/* Collapsible Cache Management Card */}
      <section
        className="rounded-[16px]"
        style={{
          backgroundColor: 'var(--surface)',
          border: '0.8px solid color-mix(in srgb, var(--outline) 35%, transparent)',
        }}
      >
        <button
          type="button"
          onClick={() => setIsCacheExpanded((v) => !v)}
          className="flex min-h-[56px] w-full items-center justify-between gap-2 px-4 py-3 text-left"
        >
          <div className="flex items-center gap-2.5">
            <Database size={18} style={{ color: 'var(--primary)' }} />
            <span className="title-medium" style={{ color: 'var(--text-primary)' }}>
              新聞暫存管理
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="label-small" style={{ color: 'var(--text-muted)' }}>
              {storageStats.cacheOnlyArticles} 篇 ·{' '}
              {formatByteSize(storageStats.cacheBytes)}
            </span>
            {isCacheExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </div>
        </button>

        {isCacheExpanded && (
          <div
            className="space-y-4 border-t px-4 pb-4 pt-3"
            style={{
              borderColor: 'color-mix(in srgb, var(--outline) 30%, transparent)',
            }}
          >
            <button
              type="button"
              disabled={
                storageStats.cacheOnlyArticles === 0 &&
                storageStats.exchangeNoticesCount === 0
              }
              onClick={() => setIsClearCacheOpen(true)}
              className="label-large inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[10px] px-4 disabled:opacity-45"
              style={{
                backgroundColor: 'var(--error-container)',
                color: 'var(--on-error-container)',
              }}
            >
              <Trash2 size={16} />
              <span>清除新聞暫存</span>
            </button>

            <div>
              <div className="flex items-center justify-between">
                <span className="title-small" style={{ color: 'var(--text-primary)' }}>
                  爬蟲單一來源上限
                </span>
                <span className="label-medium" style={{ color: 'var(--primary)' }}>
                  {preferences.maxArticlesPerSource}篇
                </span>
              </div>

              <div className="mt-2 flex flex-wrap gap-1.5">
                {PRESET_ARTICLE_LIMITS.map((limit) => {
                  const active = preferences.maxArticlesPerSource === limit;
                  return (
                    <button
                      key={limit}
                      type="button"
                      onClick={() => {
                        setCustomLimitInput(String(limit));
                        setLimitError(null);
                        void setMaxArticlesPerSource(limit);
                      }}
                      className="label-medium min-h-[40px] min-w-[56px] rounded-[8px] px-3"
                      style={{
                        backgroundColor: active
                          ? 'var(--primary-container)'
                          : 'var(--surface-container)',
                        color: active
                          ? 'var(--on-primary-container)'
                          : 'var(--text-primary)',
                      }}
                    >
                      {limit} 篇
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleLimitSubmit} className="mt-2.5 flex items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={customLimitInput}
                  onChange={(e) => setCustomLimitInput(e.target.value)}
                  placeholder="自訂 (5-500)"
                  className="body-medium h-[44px] w-36 rounded-[10px] border px-3 outline-none"
                  style={{
                    backgroundColor: 'var(--surface-container)',
                    borderColor: 'var(--outline)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="submit"
                  className="label-large min-h-[44px] rounded-[10px] px-4"
                  style={{
                    backgroundColor: 'var(--primary)',
                    color: 'var(--on-primary)',
                  }}
                >
                  確認
                </button>
              </form>
              {limitError && (
                <p className="body-small mt-1" style={{ color: 'var(--error)' }}>
                  {limitError}
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Collapsible Bookmarks Management Card */}
      <section
        className="rounded-[16px]"
        style={{
          backgroundColor: 'var(--surface)',
          border: '0.8px solid color-mix(in srgb, var(--outline) 35%, transparent)',
        }}
      >
        <button
          type="button"
          onClick={() => setIsBookmarksExpanded((v) => !v)}
          className="flex min-h-[56px] w-full items-center justify-between gap-2 px-4 py-3 text-left"
        >
          <div className="flex items-center gap-2.5">
            <Bookmark size={18} style={{ color: 'var(--secondary)' }} />
            <span className="title-medium" style={{ color: 'var(--text-primary)' }}>
              收藏新聞管理
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="label-small" style={{ color: 'var(--text-muted)' }}>
              {storageStats.bookmarkedArticles} 篇 ·{' '}
              {formatByteSize(storageStats.bookmarksBytes)}
            </span>
            {isBookmarksExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </div>
        </button>

        {isBookmarksExpanded && (
          <div
            className="flex flex-wrap gap-2 border-t px-4 pb-4 pt-3"
            style={{
              borderColor: 'color-mix(in srgb, var(--outline) 30%, transparent)',
            }}
          >
            <button
              type="button"
              onClick={() => {
                setFilterMode('BOOKMARKED');
                navigate('/');
              }}
              className="label-large min-h-[48px] flex-1 whitespace-nowrap rounded-[10px] px-4"
              style={{
                backgroundColor: 'var(--primary-container)',
                color: 'var(--on-primary-container)',
              }}
            >
              查看已收藏新聞
            </button>
            <button
              type="button"
              disabled={storageStats.bookmarkedArticles === 0}
              onClick={() => {
                setDeleteBookmarkedRecords(true);
                setIsClearBookmarksOpen(true);
              }}
              className="label-large min-h-[48px] whitespace-nowrap rounded-[10px] px-4 disabled:opacity-45"
              style={{
                backgroundColor: 'var(--error-container)',
                color: 'var(--on-error-container)',
              }}
            >
              清除收藏
            </button>
          </div>
        )}
      </section>

      {/* Auto Update Frequency Card */}
      <section
        className="rounded-[16px] p-4"
        style={{
          backgroundColor: 'var(--surface)',
          border: '0.8px solid color-mix(in srgb, var(--outline) 35%, transparent)',
        }}
      >
        <h2 className="title-medium" style={{ color: 'var(--text-primary)' }}>
          網頁自動更新
        </h2>

        <div className="mt-2.5 grid grid-cols-4 gap-1.5">
          {CRAWL_INTERVAL_OPTIONS.map((opt) => {
            const active = preferences.autoCrawlIntervalHours === opt.hours;
            return (
              <button
                key={opt.hours}
                type="button"
                onClick={() => setAutoCrawlIntervalHours(opt.hours)}
                className="label-medium min-h-[42px] whitespace-nowrap rounded-[8px] px-2"
                style={{
                  backgroundColor: active
                    ? 'var(--primary-container)'
                    : 'var(--surface-container)',
                  color: active
                    ? 'var(--on-primary-container)'
                    : 'var(--text-muted)',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div
          className="mt-3 rounded-[10px]"
          style={{
            backgroundColor: 'var(--surface-container)',
            padding: '8px 10px',
          }}
        >
          <p className="body-small" style={{ color: 'var(--text-primary)' }}>
            下次自動更新：{nextAutoUpdateLabel}
          </p>
          <div
            className="label-small mt-1.5 flex flex-wrap items-center justify-between gap-2"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>來源 {enabledSourcesCount} 個</span>
            <span>
              關鍵字 {preferences.keywords.length}・來源關注{' '}
              {preferences.watchedSourceIds.length}
            </span>
            <span>
              {preferences.lastCrawlTimestamp > 0
                ? formatRelativeTime(preferences.lastCrawlTimestamp)
                : '未爬取'}
            </span>
          </div>
        </div>

        <p className="body-small mt-2.5" style={{ color: 'var(--text-muted)' }}>
          部署於 GitHub Pages 時，GitHub Actions 將於台灣時間每日 00:00、06:00、12:00、18:00 自動爬取更新公開資料快照（排程為盡力而為機制，可能依系統負載略有延遲）。
        </p>
      </section>

      {/* Clear Cache Confirmation Modal */}
      {isClearCacheOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setIsClearCacheOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-[22px] p-5 shadow-xl"
            style={{
              backgroundColor: 'var(--surface)',
              border: '1px solid var(--outline)',
            }}
          >
            <h2 className="title-large" style={{ color: 'var(--text-primary)' }}>
              清除新聞暫存
            </h2>
            <p className="body-medium mt-2" style={{ color: 'var(--text-muted)' }}>
              將移除所有尚未收藏的新聞暫存與交易所公告，已收藏的新聞會完整保留。
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsClearCacheOpen(false)}
                className="label-large min-h-[48px] rounded-[10px] px-4"
                style={{ color: 'var(--text-muted)' }}
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsClearCacheOpen(false);
                  void clearNewsCacheOnly();
                }}
                className="label-large min-h-[48px] rounded-[10px] px-4"
                style={{
                  backgroundColor: 'var(--error)',
                  color: 'var(--on-error)',
                }}
              >
                確認清除
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear Bookmarks Confirmation Modal */}
      {isClearBookmarksOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setIsClearBookmarksOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-[22px] p-5 shadow-xl"
            style={{
              backgroundColor: 'var(--surface)',
              border: '1px solid var(--outline)',
            }}
          >
            <h2 className="title-large" style={{ color: 'var(--text-primary)' }}>
              清除收藏新聞
            </h2>
            <label className="body-medium mt-3 flex cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                checked={deleteBookmarkedRecords}
                onChange={(e) => setDeleteBookmarkedRecords(e.target.checked)}
                className="h-4 w-4 accent-[var(--primary)]"
              />
              <span style={{ color: 'var(--text-primary)' }}>
                同時刪除已取消收藏的文章資料
              </span>
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsClearBookmarksOpen(false)}
                className="label-large min-h-[48px] rounded-[10px] px-4"
                style={{ color: 'var(--text-muted)' }}
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsClearBookmarksOpen(false);
                  void clearBookmarksAction(deleteBookmarkedRecords);
                }}
                className="label-large min-h-[48px] rounded-[10px] px-4"
                style={{
                  backgroundColor: 'var(--error)',
                  color: 'var(--on-error)',
                }}
              >
                確認清除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
