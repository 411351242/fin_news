import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  CloudOff,
  ExternalLink,
  Landmark,
  Loader2,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useFinPulseStore } from '../hooks/useFinPulseStore.tsx';
import { formatTaipeiDateTime, formatTaipeiShort } from '../lib/formatters.ts';
import { getNextScheduledUpdateTaipei } from '../lib/schedule.ts';
import type { ExchangeNotice } from '../types/finpulse.ts';
import { HighlightText, sanitizeExternalHref } from './HighlightText.tsx';

export const ExchangeView: React.FC = () => {
  const {
    isReady,
    isOnline,
    isSyncingExchanges,
    notices,
    exchangeStatuses,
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
    syncExchangeNoticesNow,
  } = useFinPulseStore();

  const [isHeaderExpanded, setIsHeaderExpanded] = useState(false);
  const [selectedNotice, setSelectedNotice] = useState<ExchangeNotice | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const hasAutoSyncedRef = useRef(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const lastScrollYRef = useRef(0);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const nextUpdate = getNextScheduledUpdateTaipei(nowMs);

  // Silent auto-sync on first visit if empty & online
  useEffect(() => {
    if (!isReady || hasAutoSyncedRef.current) return;
    hasAutoSyncedRef.current = true;
    if (notices.length === 0 && navigator.onLine) {
      void syncExchangeNoticesNow(true);
    }
  }, [isReady, notices.length, syncExchangeNoticesNow]);

  // Auto-collapse on scroll down > 36px
  useEffect(() => {
    const handleScroll = () => {
      const y = window.scrollY;
      if (isHeaderExpanded && y - lastScrollYRef.current > 36) {
        searchInputRef.current?.blur();
        setIsHeaderExpanded(false);
      }
      lastScrollYRef.current = y;
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isHeaderExpanded]);

  const counts = useMemo(() => {
    let tw = 0;
    let nyse = 0;
    let nasdaq = 0;
    for (const n of notices) {
      if (n.marketRegion === 'TW') tw += 1;
      else if (n.marketRegion === 'NYSE') nyse += 1;
      else if (n.marketRegion === 'NASDAQ') nasdaq += 1;
    }
    return { total: notices.length, tw, nyse, nasdaq };
  }, [notices]);

  const latestDates = useMemo(() => {
    const pick = (region: 'TW' | 'NYSE' | 'NASDAQ') => {
      const fromStatus = exchangeStatuses.find((s) => s.marketRegion === region)?.tradingDateKey;
      const fromNotice = notices.find((n) => n.marketRegion === region)?.exchangeDateKey;
      const dateStr = fromStatus || fromNotice || '';
      return dateStr.length >= 5 ? dateStr.slice(-5) : '最新';
    };
    return {
      TW: pick('TW'),
      NYSE: pick('NYSE'),
      NASDAQ: pick('NASDAQ'),
    };
  }, [exchangeStatuses, notices]);

  const statusNotesLine = useMemo(() => {
    return exchangeStatuses
      .filter((s) => s.statusNote && s.statusNote.trim())
      .map((s) => `${s.label}: ${s.statusNote}`)
      .join(' | ');
  }, [exchangeStatuses]);

  const activeFilterCount =
    (exchangeSearchQuery.trim() ? 1 : 0) +
    exchangeSelectedRegions.length +
    (exchangeCategoryFilter !== 'ALL' ? 1 : 0);

  const handleQuickSearch = () => {
    setIsHeaderExpanded(true);
    window.setTimeout(() => searchInputRef.current?.focus(), 40);
  };

  return (
    <div className="pb-16">
      {/* Masthead */}
      <header
        className="sticky top-0 z-20 border-b"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'color-mix(in srgb, var(--outline) 35%, transparent)',
          padding: '8px 14px',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Landmark size={22} className="shrink-0" style={{ color: 'var(--primary)' }} />
            <div className="min-w-0">
              <h1
                className="title-large truncate"
                style={{ color: 'var(--text-primary)' }}
              >
                交易所公告
              </h1>
              <p className="label-small truncate" style={{ color: 'var(--text-muted)' }}>
                下次更新 {nextUpdate.taipeiTimeOnly} TST（每日 230 次・80%上限）
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-[6px]">
            <button
              type="button"
              onClick={handleQuickSearch}
              aria-label="搜尋交易所公告"
              className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-[10px]"
              style={{
                backgroundColor:
                  !isHeaderExpanded && exchangeSearchQuery.trim()
                    ? 'var(--secondary-container)'
                    : 'color-mix(in srgb, var(--surface-variant) 70%, transparent)',
                color:
                  !isHeaderExpanded && exchangeSearchQuery.trim()
                    ? 'var(--on-secondary-container)'
                    : 'var(--text-primary)',
              }}
            >
              <Search size={18} />
            </button>

            <button
              type="button"
              onClick={() => setIsHeaderExpanded((v) => !v)}
              className="label-large inline-flex min-h-[48px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] px-3"
              style={{
                backgroundColor:
                  !isHeaderExpanded && activeFilterCount > 0
                    ? 'var(--secondary-container)'
                    : 'color-mix(in srgb, var(--surface-variant) 70%, transparent)',
                color:
                  !isHeaderExpanded && activeFilterCount > 0
                    ? 'var(--on-secondary-container)'
                    : 'var(--text-primary)',
              }}
            >
              <SlidersHorizontal size={16} />
              <span>
                {isHeaderExpanded
                  ? '收合'
                  : activeFilterCount > 0
                    ? `篩選 ${activeFilterCount}`
                    : '篩選'}
              </span>
              {isHeaderExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            <button
              type="button"
              disabled={!isOnline || isSyncingExchanges}
              onClick={() => void syncExchangeNoticesNow(false)}
              className="label-large inline-flex min-h-[48px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] px-3 py-2 disabled:opacity-60"
              style={{
                backgroundColor: 'var(--primary)',
                color: 'var(--on-primary)',
              }}
            >
              {!isOnline ? (
                <>
                  <CloudOff size={16} />
                  <span>離線</span>
                </>
              ) : isSyncingExchanges ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>同步中</span>
                </>
              ) : (
                <>
                  <RefreshCw size={16} />
                  <span>同步當日</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Collapsed Single-Row Quick Filter Chips */}
        {!isHeaderExpanded && (
          <div className="no-scrollbar mt-2 flex items-center gap-[6px] overflow-x-auto">
            <button
              type="button"
              onClick={clearExchangeRegions}
              className="label-large min-h-[40px] shrink-0 whitespace-nowrap rounded-[10px] px-3"
              style={{
                backgroundColor:
                  exchangeSelectedRegions.length === 0
                    ? 'var(--primary-container)'
                    : 'var(--surface-container)',
                color:
                  exchangeSelectedRegions.length === 0
                    ? 'var(--on-primary-container)'
                    : 'var(--text-muted)',
              }}
            >
              全部 ({counts.total})
            </button>
            <button
              type="button"
              onClick={() => toggleExchangeRegion('TW')}
              className="label-large min-h-[40px] shrink-0 whitespace-nowrap rounded-[10px] px-3"
              style={{
                backgroundColor: exchangeSelectedRegions.includes('TW')
                  ? 'var(--primary-container)'
                  : 'var(--surface-container)',
                color: exchangeSelectedRegions.includes('TW')
                  ? 'var(--on-primary-container)'
                  : 'var(--text-muted)',
              }}
            >
              台灣 TWSE ({counts.tw})
            </button>
            <button
              type="button"
              onClick={() => toggleExchangeRegion('NYSE')}
              className="label-large min-h-[40px] shrink-0 whitespace-nowrap rounded-[10px] px-3"
              style={{
                backgroundColor: exchangeSelectedRegions.includes('NYSE')
                  ? 'var(--tertiary-container)'
                  : 'var(--surface-container)',
                color: exchangeSelectedRegions.includes('NYSE')
                  ? 'var(--on-tertiary-container)'
                  : 'var(--text-muted)',
              }}
            >
              紐約 NYSE ({counts.nyse})
            </button>
            <button
              type="button"
              onClick={() => toggleExchangeRegion('NASDAQ')}
              className="label-large min-h-[40px] shrink-0 whitespace-nowrap rounded-[10px] px-3"
              style={{
                backgroundColor: exchangeSelectedRegions.includes('NASDAQ')
                  ? 'var(--secondary-container)'
                  : 'var(--surface-container)',
                color: exchangeSelectedRegions.includes('NASDAQ')
                  ? 'var(--on-secondary-container)'
                  : 'var(--text-muted)',
              }}
            >
              那斯達克 ({counts.nasdaq})
            </button>
          </div>
        )}

        {/* Active Filters Bar */}
        {activeFilterCount > 0 && (
          <div className="no-scrollbar mt-[6px] flex items-center gap-[6px] overflow-x-auto">
            <button
              type="button"
              onClick={resetExchangeFilters}
              className="label-medium inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] px-2.5"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--error-container) 70%, transparent)',
                color: 'var(--on-error-container)',
              }}
            >
              <X size={12} />
              <span>清除全部</span>
            </button>

            {exchangeSearchQuery.trim() && (
              <button
                type="button"
                onClick={() => setExchangeSearchQuery('')}
                className="label-medium inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] px-2.5"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--secondary-container) 78%, transparent)',
                  color: 'var(--on-secondary-container)',
                }}
              >
                <span>搜尋:{exchangeSearchQuery.trim()}</span>
                <X size={12} />
              </button>
            )}

            {exchangeSelectedRegions.map((reg) => (
              <button
                key={reg}
                type="button"
                onClick={() => toggleExchangeRegion(reg)}
                className="label-medium inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] px-2.5"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--secondary-container) 78%, transparent)',
                  color: 'var(--on-secondary-container)',
                }}
              >
                <span>{reg}</span>
                <X size={12} />
              </button>
            ))}

            {exchangeCategoryFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setExchangeCategoryFilter('ALL')}
                className="label-medium inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] px-2.5"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--secondary-container) 78%, transparent)',
                  color: 'var(--on-secondary-container)',
                }}
              >
                <span>
                  {exchangeCategoryFilter === 'MARKET_NOTICE'
                    ? '市場/停牌公告'
                    : '公司重大訊息'}
                </span>
                <X size={12} />
              </button>
            )}
          </div>
        )}

        {/* Expanded Filter Panel */}
        {isHeaderExpanded && (
          <div
            className="mt-2.5 space-y-2.5 border-t pt-2.5"
            style={{
              borderColor: 'color-mix(in srgb, var(--outline) 35%, transparent)',
            }}
          >
            {/* 4-Tile Exchange Board */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <button
                type="button"
                onClick={clearExchangeRegions}
                className="flex min-h-[60px] flex-col items-start justify-between rounded-[12px] p-2.5 text-left transition-colors"
                style={{
                  backgroundColor:
                    exchangeSelectedRegions.length === 0
                      ? 'var(--primary-container)'
                      : 'var(--surface-container)',
                  border:
                    exchangeSelectedRegions.length === 0
                      ? '1.2px solid var(--primary)'
                      : '0.7px solid color-mix(in srgb, var(--outline) 30%, transparent)',
                }}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className="title-small" style={{ color: 'var(--text-primary)' }}>
                    全部
                  </span>
                  <span className="label-medium" style={{ color: 'var(--primary)' }}>
                    {counts.total}
                  </span>
                </div>
                <span className="label-small" style={{ color: 'var(--text-muted)' }}>
                  當日彙整
                </span>
              </button>

              <button
                type="button"
                onClick={() => toggleExchangeRegion('TW')}
                className="flex min-h-[60px] flex-col items-start justify-between rounded-[12px] p-2.5 text-left transition-colors"
                style={{
                  backgroundColor: exchangeSelectedRegions.includes('TW')
                    ? 'var(--primary-container)'
                    : 'var(--surface-container)',
                  border: exchangeSelectedRegions.includes('TW')
                    ? '1.2px solid var(--primary)'
                    : '0.7px solid color-mix(in srgb, var(--outline) 30%, transparent)',
                }}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className="title-small" style={{ color: 'var(--text-primary)' }}>
                    台灣 TWSE
                  </span>
                  <span className="label-medium" style={{ color: 'var(--primary)' }}>
                    {counts.tw}
                  </span>
                </div>
                <span className="label-small" style={{ color: 'var(--text-muted)' }}>
                  交易日 {latestDates.TW}
                </span>
              </button>

              <button
                type="button"
                onClick={() => toggleExchangeRegion('NYSE')}
                className="flex min-h-[60px] flex-col items-start justify-between rounded-[12px] p-2.5 text-left transition-colors"
                style={{
                  backgroundColor: exchangeSelectedRegions.includes('NYSE')
                    ? 'var(--tertiary-container)'
                    : 'var(--surface-container)',
                  border: exchangeSelectedRegions.includes('NYSE')
                    ? '1.2px solid var(--tertiary)'
                    : '0.7px solid color-mix(in srgb, var(--outline) 30%, transparent)',
                }}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className="title-small" style={{ color: 'var(--text-primary)' }}>
                    紐約 NYSE
                  </span>
                  <span className="label-medium" style={{ color: 'var(--tertiary)' }}>
                    {counts.nyse}
                  </span>
                </div>
                <span className="label-small" style={{ color: 'var(--text-muted)' }}>
                  交易日 {latestDates.NYSE}
                </span>
              </button>

              <button
                type="button"
                onClick={() => toggleExchangeRegion('NASDAQ')}
                className="flex min-h-[60px] flex-col items-start justify-between rounded-[12px] p-2.5 text-left transition-colors"
                style={{
                  backgroundColor: exchangeSelectedRegions.includes('NASDAQ')
                    ? 'var(--secondary-container)'
                    : 'var(--surface-container)',
                  border: exchangeSelectedRegions.includes('NASDAQ')
                    ? '1.2px solid var(--secondary)'
                    : '0.7px solid color-mix(in srgb, var(--outline) 30%, transparent)',
                }}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className="title-small" style={{ color: 'var(--text-primary)' }}>
                    那斯達克
                  </span>
                  <span className="label-medium" style={{ color: 'var(--secondary)' }}>
                    {counts.nasdaq}
                  </span>
                </div>
                <span className="label-small" style={{ color: 'var(--text-muted)' }}>
                  交易日 {latestDates.NASDAQ}
                </span>
              </button>
            </div>

            {/* Search Box */}
            <div
              className="flex items-center gap-2 rounded-[12px] border px-3"
              style={{
                backgroundColor: 'var(--surface-container)',
                borderColor: 'color-mix(in srgb, var(--outline) 45%, transparent)',
              }}
            >
              <Search size={18} style={{ color: 'var(--text-muted)' }} />
              <input
                ref={searchInputRef}
                type="text"
                value={exchangeSearchQuery}
                onChange={(e) => setExchangeSearchQuery(e.target.value)}
                placeholder="搜尋代碼、公司或公告（空白=多詞，-詞=排除）…"
                className="body-medium h-[44px] w-full bg-transparent outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
              {exchangeSearchQuery && (
                <button
                  type="button"
                  onClick={() => setExchangeSearchQuery('')}
                  aria-label="清除搜尋"
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={16} />
                </button>
              )}
            </div>

            {/* Notice Category Chips */}
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
              {[
                { id: 'ALL', label: '全部類型' },
                { id: 'MARKET_NOTICE', label: '市場/停牌公告' },
                { id: 'COMPANY_DISCLOSURE', label: '公司重大訊息' },
              ].map((cat) => {
                const active = exchangeCategoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() =>
                      setExchangeCategoryFilter(
                        cat.id as 'ALL' | 'MARKET_NOTICE' | 'COMPANY_DISCLOSURE',
                      )
                    }
                    className="label-medium min-h-[36px] shrink-0 whitespace-nowrap rounded-[8px] px-3"
                    style={{
                      backgroundColor: active
                        ? 'var(--primary-container)'
                        : 'var(--surface-container)',
                      color: active
                        ? 'var(--on-primary-container)'
                        : 'var(--text-muted)',
                    }}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            {/* Status Notes Line */}
            {statusNotesLine && (
              <div
                className="body-small rounded-[8px] px-3 py-2"
                style={{
                  backgroundColor: 'var(--surface-variant)',
                  color: 'var(--text-muted)',
                }}
              >
                {statusNotesLine}
              </div>
            )}
          </div>
        )}
      </header>

      {/* Notice List */}
      {filteredNotices.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
          <Landmark size={36} style={{ color: 'var(--text-muted)' }} />
          <p className="title-medium mt-3" style={{ color: 'var(--text-primary)' }}>
            {isSyncingExchanges
              ? '正在同步台美交易所當日公告…'
              : activeFilterCount > 0
                ? '沒有符合條件的交易所公告'
                : '尚未有交易所公告資料'}
          </p>
          {!isSyncingExchanges && activeFilterCount > 0 && (
            <button
              type="button"
              onClick={resetExchangeFilters}
              className="label-large mt-4 min-h-[48px] rounded-[10px] px-5"
              style={{
                backgroundColor: 'var(--primary)',
                color: 'var(--on-primary)',
              }}
            >
              重設篩選
            </button>
          )}
        </div>
      ) : (
        <div
          className="grid gap-x-[10px] gap-y-[8px] px-[12px] py-[10px]"
          style={{
            gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))',
          }}
        >
          {filteredNotices.map((notice) => {
            const isAlertCategory =
              notice.noticeCategory.includes('停牌') ||
              notice.noticeCategory.includes('處置');

            const regionBg =
              notice.marketRegion === 'TW'
                ? 'var(--primary-container)'
                : notice.marketRegion === 'NYSE'
                  ? 'var(--tertiary-container)'
                  : 'var(--secondary-container)';
            const regionFg =
              notice.marketRegion === 'TW'
                ? 'var(--on-primary-container)'
                : notice.marketRegion === 'NYSE'
                  ? 'var(--on-tertiary-container)'
                  : 'var(--on-secondary-container)';

            return (
              <article
                key={notice.id}
                onClick={() => setSelectedNotice(notice)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedNotice(notice);
                  }
                }}
                tabIndex={0}
                role="button"
                className="cursor-pointer rounded-[14px] transition-colors"
                style={{
                  backgroundColor: 'var(--surface)',
                  padding: '12px',
                  border: '0.8px solid color-mix(in srgb, var(--outline) 35%, transparent)',
                }}
              >
                {/* Top Badges + Local Time */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span
                      className="label-small rounded-[6px] px-1.5 py-0.5 font-semibold"
                      style={{ backgroundColor: regionBg, color: regionFg }}
                    >
                      {notice.exchangeCode}
                    </span>
                    <span
                      className="label-small rounded-[6px] px-1.5 py-0.5 font-semibold"
                      style={{
                        backgroundColor: isAlertCategory
                          ? 'color-mix(in srgb, var(--error) 14%, transparent)'
                          : 'var(--surface-container)',
                        color: isAlertCategory ? 'var(--error)' : 'var(--text-muted)',
                      }}
                    >
                      {notice.noticeCategory}
                    </span>
                    {notice.ticker && (
                      <span
                        className="label-small rounded-[6px] px-1.5 py-0.5 font-semibold"
                        style={{
                          backgroundColor: 'var(--surface-variant)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {notice.ticker}
                      </span>
                    )}
                  </div>
                  <span className="label-small shrink-0" style={{ color: 'var(--text-muted)' }}>
                    {notice.localTimeLabel}
                  </span>
                </div>

                {/* Middle: Title + Issuer + Taipei time */}
                <h3
                  className="title-small mt-2 line-clamp-2"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <HighlightText
                    text={notice.title}
                    terms={exchangeHighlightTerms}
                  />
                </h3>
                <p className="body-small mt-1 truncate" style={{ color: 'var(--text-muted)' }}>
                  {notice.companyOrIssuer} ・ 台時 {formatTaipeiShort(notice.publishedAt)}
                </p>

                {notice.detail && notice.detail !== notice.title && (
                  <p
                    className="body-small mt-1.5 line-clamp-2"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {notice.detail}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Detail Modal */}
      {selectedNotice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setSelectedNotice(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-[22px] p-5 shadow-xl"
            style={{
              backgroundColor: 'var(--surface)',
              border: '1px solid var(--outline)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className="label-small rounded-[6px] px-2 py-0.5 font-semibold"
                  style={{
                    backgroundColor: 'var(--primary-container)',
                    color: 'var(--on-primary-container)',
                  }}
                >
                  {selectedNotice.exchangeName} ({selectedNotice.exchangeCode})
                </span>
                <span
                  className="label-small rounded-[6px] px-2 py-0.5 font-semibold"
                  style={{
                    backgroundColor: 'var(--surface-container)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {selectedNotice.noticeCategory}
                </span>
                {selectedNotice.ticker && (
                  <span
                    className="label-small rounded-[6px] px-2 py-0.5 font-semibold"
                    style={{
                      backgroundColor: 'var(--secondary-container)',
                      color: 'var(--on-secondary-container)',
                    }}
                  >
                    {selectedNotice.ticker}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedNotice(null)}
                aria-label="關閉詳情"
                className="flex min-h-[48px] min-w-[48px] -mr-2 -mt-2 items-center justify-center rounded-[10px]"
                style={{ color: 'var(--text-muted)' }}
              >
                <X size={20} />
              </button>
            </div>

            <h2
              className="title-large mt-2"
              style={{ color: 'var(--text-primary)' }}
            >
              {selectedNotice.title}
            </h2>

            <div
              className="body-small mt-3 space-y-1 rounded-[12px] p-3"
              style={{
                backgroundColor: 'var(--surface-container)',
                color: 'var(--text-muted)',
              }}
            >
              <div>發行／公司：{selectedNotice.companyOrIssuer}</div>
              <div>
                交易所日期：{selectedNotice.exchangeDateKey}（當地{' '}
                {selectedNotice.localTimeLabel}）
              </div>
              <div>台灣時間：{formatTaipeiDateTime(selectedNotice.publishedAt)}</div>
            </div>

            <p
              className="body-medium mt-3 whitespace-pre-line"
              style={{ color: 'var(--text-primary)' }}
            >
              {selectedNotice.detail}
            </p>

            <a
              href={sanitizeExternalHref(selectedNotice.url)}
              target="_blank"
              rel="noopener noreferrer"
              className="label-large mt-5 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] px-4 py-2.5"
              style={{
                backgroundColor: 'var(--primary)',
                color: 'var(--on-primary)',
              }}
            >
              <ExternalLink size={16} />
              <span>開啟官方原始公告</span>
            </a>
          </div>
        </div>
      )}
    </div>
  );
};
