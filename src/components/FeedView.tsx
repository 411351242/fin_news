import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bookmark,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Globe,
  Mail,
  MailOpen,
  Newspaper,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from 'lucide-react';
import { useFinPulseStore } from '../hooks/useFinPulseStore.tsx';
import { formatRelativeTime, formatTaipeiShort } from '../lib/formatters.ts';
import { getNextScheduledUpdateTaipei } from '../lib/schedule.ts';
import type { ArticleDisplayItem } from '../types/finpulse.ts';
import { HighlightText } from './HighlightText.tsx';

const CATEGORY_CHIPS = ['全部', '歐美市場', '亞洲財經', '總經快訊'] as const;

interface ArticleCardProps {
  item: ArticleDisplayItem;
  highlightTerms: string[];
  onOpen: (id: string) => void;
  onToggleRead: (id: string, nextRead: boolean) => void;
  onToggleBookmark: (article: ArticleDisplayItem['article']) => void;
}

const NewsArticleCard: React.FC<ArticleCardProps> = ({
  item,
  highlightTerms,
  onOpen,
  onToggleRead,
  onToggleBookmark,
}) => {
  const { article, matchedKeywords, isWatchedSource, isInWatchlist, searchMatchHint } = item;
  const [imgFailed, setImgFailed] = useState(false);

  const combinedTerms = Array.from(new Set([...matchedKeywords, ...highlightTerms]));
  const showImage = Boolean(article.imageUrl) && !imgFailed;

  return (
    <article
      onClick={() => onOpen(article.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(article.id);
        }
      }}
      tabIndex={0}
      role="button"
      aria-label={article.title}
      className="group cursor-pointer rounded-[14px] transition-colors duration-150"
      style={{
        backgroundColor: 'var(--surface)',
        padding: '10px 12px',
        border: isInWatchlist
          ? '1.2px solid color-mix(in srgb, var(--secondary) 55%, transparent)'
          : '0.8px solid color-mix(in srgb, var(--outline) 35%, transparent)',
      }}
    >
      {/* Top Row: Unread dot + Source label + Time | Action IconButtons */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          {!article.isRead && (
            <span
              className="h-[7px] w-[7px] shrink-0 rounded-full"
              style={{ backgroundColor: 'var(--primary)' }}
              aria-label="未讀"
            />
          )}
          <span
            className="label-small truncate rounded-[5px] px-1.5 py-0.5 font-semibold"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--primary-container) 70%, transparent)',
              color: 'var(--on-primary-container)',
            }}
          >
            {article.sourceName}
          </span>
          <span className="label-small shrink-0" style={{ color: 'var(--text-muted)' }}>
            {formatRelativeTime(article.publishedAt)}
          </span>
        </div>

        <div
          className="flex shrink-0 items-center -mr-2"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onToggleRead(article.id, !article.isRead)}
            aria-label={article.isRead ? '標為未讀' : '標為已讀'}
            title={article.isRead ? '標為未讀' : '標為已讀'}
            className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-[10px] transition-colors hover:opacity-80"
            style={{ color: 'var(--text-muted)' }}
          >
            {article.isRead ? <Mail size={18} /> : <MailOpen size={18} />}
          </button>
          <button
            type="button"
            onClick={() => onToggleBookmark(article)}
            aria-label={article.isBookmarked ? '解除收藏' : '加入收藏'}
            title={article.isBookmarked ? '解除收藏' : '加入收藏'}
            className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-[10px] transition-colors hover:opacity-80"
            style={{
              color: article.isBookmarked ? 'var(--secondary)' : 'var(--text-muted)',
            }}
          >
            <Bookmark
              size={18}
              style={{
                fill: article.isBookmarked ? 'var(--secondary)' : 'none',
              }}
            />
          </button>
        </div>
      </div>

      {/* Content Row */}
      <div className="mt-1 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3
            className="title-medium line-clamp-2"
            style={{
              color: article.isRead
                ? 'color-mix(in srgb, var(--text-primary) 65%, transparent)'
                : 'var(--text-primary)',
            }}
          >
            <HighlightText text={article.title} terms={combinedTerms} />
          </h3>

          {searchMatchHint && (
            <div className="mt-1">
              <span
                className="label-small inline-block rounded-[4px] px-1.5 py-0.5 font-semibold"
                style={{
                  backgroundColor: 'var(--primary-container)',
                  color: 'var(--on-primary-container)',
                }}
              >
                {searchMatchHint}
              </span>
            </div>
          )}

          <p
            className="body-small mt-1 line-clamp-2"
            style={{ color: 'var(--text-muted)' }}
          >
            {article.summary}
          </p>
        </div>

        {showImage && (
          <img
            src={article.imageUrl!}
            alt={article.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="aspect-square w-[clamp(60px,6.5vw,80px)] shrink-0 rounded-[10px] object-cover"
          />
        )}
      </div>

      {/* Watchlist Footer Row */}
      {isInWatchlist && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {isWatchedSource && (
            <span
              className="label-small inline-flex items-center gap-0.5 rounded-[6px] px-1.5 py-0.5 font-semibold"
              style={{
                backgroundColor: 'var(--primary-container)',
                color: 'var(--on-primary-container)',
              }}
            >
              ★ 關注來源
            </span>
          )}
          {matchedKeywords.map((kw) => (
            <span
              key={kw}
              className="label-small inline-flex items-center gap-0.5 rounded-[6px] px-1.5 py-0.5 font-semibold"
              style={{
                backgroundColor: 'var(--secondary-container)',
                color: 'var(--on-secondary-container)',
              }}
            >
              ★ {kw}
            </span>
          ))}
        </div>
      )}
    </article>
  );
};

export const FeedView: React.FC = () => {
  const navigate = useNavigate();
  const {
    isOnline,
    isCrawling,
    preferences,
    sources,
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
    markArticleRead,
    markAllVisibleRead,
    requestToggleBookmark,
  } = useFinPulseStore();

  const [isHeaderExpanded, setIsHeaderExpanded] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const openScrollYRef = useRef<number>(0);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Reset baseline scroll offset when filter panel opens; only collapse after intentional downward scroll
  useEffect(() => {
    if (!isHeaderExpanded) return;
    openScrollYRef.current = window.scrollY;

    const handleScroll = () => {
      const currentY = window.scrollY;
      if (currentY < openScrollYRef.current) {
        openScrollYRef.current = currentY;
        return;
      }
      if (
        document.activeElement !== searchInputRef.current &&
        currentY - openScrollYRef.current > 180
      ) {
        setIsHeaderExpanded(false);
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isHeaderExpanded]);

  const handleQuickSearchClick = () => {
    setIsHeaderExpanded(true);
    window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 40);
  };

  const {
    items,
    totalCount,
    unreadCount,
    visibleUnreadCount,
    watchlistMatchedCount,
    bookmarkedCount,
    keywordCounts,
    availableSources,
    highlightTerms,
    activeFilterCount,
    advancedFilterCount,
  } = feedState;

  const hasActiveSearchOutside = !isHeaderExpanded && searchQuery.trim() !== '';
  const hasOwnerWatchlist =
    preferences.keywords.length > 0 || preferences.watchedSourceIds.length > 0;
  const nextUpdate = getNextScheduledUpdateTaipei(nowMs);

  return (
    <div className="pb-16">
      {/* Sticky Masthead */}
      <header
        className="sticky top-0 z-30 border-b px-3.5 py-2 sm:px-5 lg:px-6"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'color-mix(in srgb, var(--outline) 35%, transparent)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h1
              className="title-large truncate"
              style={{ color: 'var(--text-primary)' }}
            >
              財經快報 FinPulse
            </h1>
            <p
              className="label-small truncate mt-0.5"
              style={{ color: 'var(--text-muted)' }}
            >
              {preferences.lastCrawlTimestamp > 0
                ? `更新 ${formatTaipeiShort(preferences.lastCrawlTimestamp)} TST · 下次 ${nextUpdate.taipeiTimeOnly} TST · ${items.length}/${totalCount} 則`
                : `尚未同步 · 下次 ${nextUpdate.taipeiTimeOnly} TST`}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-[6px]">
            {/* Quick Search Button */}
            <button
              type="button"
              onClick={handleQuickSearchClick}
              aria-label="搜尋新聞"
              className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-[10px] transition-colors"
              style={{
                backgroundColor: hasActiveSearchOutside
                  ? 'var(--secondary-container)'
                  : 'color-mix(in srgb, var(--surface-variant) 70%, transparent)',
                color: hasActiveSearchOutside
                  ? 'var(--on-secondary-container)'
                  : 'var(--text-primary)',
              }}
            >
              <Search size={18} />
            </button>

            {/* Expand/Collapse Filter Button */}
            <button
              type="button"
              onClick={() => setIsHeaderExpanded((v) => !v)}
              className="label-large inline-flex min-h-[48px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] px-3 transition-colors"
              style={{
                backgroundColor:
                  !isHeaderExpanded && advancedFilterCount > 0
                    ? 'var(--secondary-container)'
                    : 'color-mix(in srgb, var(--surface-variant) 70%, transparent)',
                color:
                  !isHeaderExpanded && advancedFilterCount > 0
                    ? 'var(--on-secondary-container)'
                    : 'var(--text-primary)',
              }}
            >
              <SlidersHorizontal size={16} />
              <span>
                {isHeaderExpanded
                  ? '收合'
                  : advancedFilterCount > 0
                    ? `篩選 ${advancedFilterCount}`
                    : '篩選'}
              </span>
              {isHeaderExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
          </div>
        </div>

        {/* Crawling indeterminate progress bar */}
        {isCrawling && (
          <div
            className="mt-2 h-[4px] w-full overflow-hidden rounded-full"
            style={{ backgroundColor: 'var(--surface-variant)' }}
          >
            <div
              className="finpulse-progress-bar h-full w-1/3 rounded-full"
              style={{ backgroundColor: 'var(--primary)' }}
            />
          </div>
        )}

        {/* Quick Mode Bar */}
        <div className="no-scrollbar mt-2 flex items-center gap-[6px] overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              setFilterMode('ALL');
              setUnreadOnly(false);
              clearKeywordFilters();
            }}
            className="label-large inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] px-3 transition-colors"
            style={{
              backgroundColor:
                filterMode === 'ALL' && !unreadOnly && selectedKeywords.length === 0
                  ? 'var(--primary-container)'
                  : 'var(--surface-container)',
              color:
                filterMode === 'ALL' && !unreadOnly && selectedKeywords.length === 0
                  ? 'var(--on-primary-container)'
                  : 'var(--text-muted)',
            }}
          >
            <span>全部 ({totalCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setUnreadOnly(!unreadOnly)}
            className="label-large inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] px-3 transition-colors"
            style={{
              backgroundColor: unreadOnly
                ? 'var(--primary-container)'
                : 'var(--surface-container)',
              color: unreadOnly
                ? 'var(--on-primary-container)'
                : 'var(--text-muted)',
            }}
          >
            {unreadOnly ? <Check size={15} /> : <Mail size={15} />}
            <span>未讀 ({unreadCount})</span>
          </button>

          {hasOwnerWatchlist && (
            <button
              type="button"
              onClick={() =>
                setFilterMode(filterMode === 'WATCHLIST' ? 'ALL' : 'WATCHLIST')
              }
              className="label-large inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] px-3 transition-colors"
              style={{
                backgroundColor:
                  filterMode === 'WATCHLIST'
                    ? 'var(--secondary-container)'
                    : 'var(--surface-container)',
                color:
                  filterMode === 'WATCHLIST'
                    ? 'var(--on-secondary-container)'
                    : 'var(--text-muted)',
              }}
            >
              <Star size={15} />
              <span>關注 ({watchlistMatchedCount})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              setFilterMode(filterMode === 'BOOKMARKED' ? 'ALL' : 'BOOKMARKED')
            }
            className="label-large inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] px-3 transition-colors"
            style={{
              backgroundColor:
                filterMode === 'BOOKMARKED'
                  ? 'var(--primary-container)'
                  : 'var(--surface-container)',
              color:
                filterMode === 'BOOKMARKED'
                  ? 'var(--on-primary-container)'
                  : 'var(--text-muted)',
            }}
          >
            <Bookmark size={15} />
            <span>收藏 ({bookmarkedCount})</span>
          </button>

          {visibleUnreadCount > 0 && (
            <button
              type="button"
              onClick={() => void markAllVisibleRead()}
              className="label-large inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] px-3 transition-colors"
              style={{
                backgroundColor: 'var(--surface-container)',
                color: 'var(--primary)',
              }}
            >
              <CheckCheck size={15} />
              <span>標為已讀 ({visibleUnreadCount})</span>
            </button>
          )}
        </div>

        {/* Active Filters Bar */}
        {activeFilterCount > 0 && (
          <div className="no-scrollbar mt-[6px] flex items-center gap-[6px] overflow-x-auto">
            <button
              type="button"
              onClick={resetAllFeedFilters}
              className="label-medium inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] px-2.5"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--error-container) 70%, transparent)',
                color: 'var(--on-error-container)',
              }}
            >
              <X size={12} />
              <span>清除</span>
            </button>

            {searchQuery.trim() && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="label-medium inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] px-2.5"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--secondary-container) 78%, transparent)',
                  color: 'var(--on-secondary-container)',
                }}
              >
                <span>
                  {searchQuery.trim()}
                  {searchScope === 'TITLE_ONLY' ? ' (標題)' : ''}
                </span>
                <X size={12} />
              </button>
            )}

            {unreadOnly && (
              <button
                type="button"
                onClick={() => setUnreadOnly(false)}
                className="label-medium inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] px-2.5"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--secondary-container) 78%, transparent)',
                  color: 'var(--on-secondary-container)',
                }}
              >
                <span>未讀</span>
                <X size={12} />
              </button>
            )}

            {filterMode !== 'ALL' && (
              <button
                type="button"
                onClick={() => setFilterMode('ALL')}
                className="label-medium inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] px-2.5"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--secondary-container) 78%, transparent)',
                  color: 'var(--on-secondary-container)',
                }}
              >
                <span>
                  {filterMode === 'WATCHLIST'
                    ? '關注'
                    : filterMode === 'BOOKMARKED'
                      ? '收藏'
                      : '暫存'}
                </span>
                <X size={12} />
              </button>
            )}

            {selectedCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => toggleCategoryFilter(cat)}
                className="label-medium inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] px-2.5"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--secondary-container) 78%, transparent)',
                  color: 'var(--on-secondary-container)',
                }}
              >
                <span>{cat}</span>
                <X size={12} />
              </button>
            ))}

            {selectedSourceIds.map((sid) => {
              const srcName = sources.find((s) => s.id === sid)?.name ?? sid;
              return (
                <button
                  key={sid}
                  type="button"
                  onClick={() => toggleSourceFilter(sid)}
                  className="label-medium inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] px-2.5"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--secondary-container) 78%, transparent)',
                    color: 'var(--on-secondary-container)',
                  }}
                >
                  <span>{srcName}</span>
                  <X size={12} />
                </button>
              );
            })}

            {selectedKeywords.length >= 2 && (
              <button
                type="button"
                onClick={() =>
                  setKeywordMatchMode(keywordMatchMode === 'ANY' ? 'ALL' : 'ANY')
                }
                className="label-medium inline-flex min-h-[36px] shrink-0 items-center whitespace-nowrap rounded-[8px] px-2.5"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--primary-container) 75%, transparent)',
                  color: 'var(--on-primary-container)',
                }}
              >
                {keywordMatchMode === 'ANY' ? '任一符合' : '同時包含'}
              </button>
            )}

            {selectedKeywords.map((kw) => (
              <button
                key={kw}
                type="button"
                onClick={() => toggleKeywordFilter(kw)}
                className="label-medium inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] px-2.5"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--secondary-container) 78%, transparent)',
                  color: 'var(--on-secondary-container)',
                }}
              >
                <span>#{kw}</span>
                <X size={12} />
              </button>
            ))}
          </div>
        )}

        {/* Collapsible Advanced Search & Multi-Select Panel */}
        {isHeaderExpanded && (
          <div
            className="mt-2.5 max-h-[calc(100dvh-140px)] space-y-2 overflow-y-auto border-t pt-2.5"
            style={{
              borderColor: 'color-mix(in srgb, var(--outline) 35%, transparent)',
            }}
          >
            {/* Search Input */}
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
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜尋（空白多詞 / -排除）"
                className="body-medium h-[44px] w-full bg-transparent outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="清除搜尋"
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={16} />
                </button>
              )}
            </div>

            {/* Search Scope Row */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSearchScope('ALL_CONTENT')}
                  className="label-medium min-h-[36px] whitespace-nowrap rounded-[8px] px-2.5"
                  style={{
                    backgroundColor:
                      searchScope === 'ALL_CONTENT'
                        ? 'var(--primary-container)'
                        : 'var(--surface-container)',
                    color:
                      searchScope === 'ALL_CONTENT'
                        ? 'var(--on-primary-container)'
                        : 'var(--text-muted)',
                  }}
                >
                  標題與內文
                </button>
                <button
                  type="button"
                  onClick={() => setSearchScope('TITLE_ONLY')}
                  className="label-medium min-h-[36px] whitespace-nowrap rounded-[8px] px-2.5"
                  style={{
                    backgroundColor:
                      searchScope === 'TITLE_ONLY'
                        ? 'var(--primary-container)'
                        : 'var(--surface-container)',
                    color:
                      searchScope === 'TITLE_ONLY'
                        ? 'var(--on-primary-container)'
                        : 'var(--text-muted)',
                  }}
                >
                  僅標題
                </button>
              </div>
              {searchQuery.trim() !== '' && (
                <span className="label-medium" style={{ color: 'var(--primary)' }}>
                  {items.length} 則
                </span>
              )}
            </div>

            {/* Owner-defined Keywords Row (only shown if owner configured any) */}
            {preferences.keywords.length > 0 && (
              <div className="no-scrollbar flex items-center gap-[6px] overflow-x-auto">
                {selectedKeywords.length >= 1 && (
                  <button
                    type="button"
                    onClick={clearKeywordFilters}
                    className="label-medium min-h-[36px] shrink-0 whitespace-nowrap rounded-[8px] px-2.5"
                    style={{
                      backgroundColor: 'var(--surface-container)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    全部
                  </button>
                )}

                {selectedKeywords.length >= 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      setKeywordMatchMode(keywordMatchMode === 'ANY' ? 'ALL' : 'ANY')
                    }
                    className="label-medium min-h-[36px] shrink-0 whitespace-nowrap rounded-[8px] px-2.5"
                    style={{
                      backgroundColor: 'var(--primary-container)',
                      color: 'var(--on-primary-container)',
                    }}
                  >
                    {keywordMatchMode === 'ANY' ? '任一符合' : '同時包含'}
                  </button>
                )}

                {preferences.keywords.map((kw) => {
                  const selected = selectedKeywords.includes(kw);
                  return (
                    <button
                      key={kw}
                      type="button"
                      onClick={() => toggleKeywordFilter(kw)}
                      className="label-medium inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] px-2.5"
                      style={{
                        backgroundColor: selected
                          ? 'var(--secondary-container)'
                          : 'var(--surface-container)',
                        color: selected
                          ? 'var(--on-secondary-container)'
                          : 'var(--text-muted)',
                      }}
                    >
                      {selected && <Check size={15} />}
                      <span>
                        #{kw} ({keywordCounts[kw] ?? 0})
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Multi-select Category Row */}
            <div className="no-scrollbar flex items-center gap-[6px] overflow-x-auto">
              {CATEGORY_CHIPS.map((cat) => {
                const isAll = cat === '全部';
                const active = isAll
                  ? selectedCategories.length === 0
                  : selectedCategories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() =>
                      isAll ? clearCategoryFilters() : toggleCategoryFilter(cat)
                    }
                    className="label-medium shrink-0 whitespace-nowrap rounded-[8px] px-[10px] py-[5px] min-h-[36px]"
                    style={{
                      backgroundColor: active
                        ? 'var(--primary-container)'
                        : 'var(--surface-container)',
                      color: active
                        ? 'var(--on-primary-container)'
                        : 'var(--text-muted)',
                    }}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            {/* Multi-select Sources Row */}
            <div className="no-scrollbar flex items-center gap-[6px] overflow-x-auto">
              <button
                type="button"
                onClick={clearSourceFilters}
                className="label-medium inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] px-2.5"
                style={{
                  backgroundColor:
                    selectedSourceIds.length === 0
                      ? 'var(--primary-container)'
                      : 'var(--surface-container)',
                  color:
                    selectedSourceIds.length === 0
                      ? 'var(--on-primary-container)'
                      : 'var(--text-muted)',
                }}
              >
                <Globe size={15} />
                <span>全部</span>
              </button>

              {availableSources.map((src) => {
                const active = selectedSourceIds.includes(src.id);
                return (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => toggleSourceFilter(src.id)}
                    className="label-medium inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] px-2.5"
                    style={{
                      backgroundColor: active
                        ? 'var(--primary-container)'
                        : 'var(--surface-container)',
                      color: active
                        ? 'var(--on-primary-container)'
                        : 'var(--text-muted)',
                    }}
                  >
                    {active && <Check size={14} />}
                    <span>
                      {src.name} ({src.count})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Offline Banner */}
      {!isOnline && (
        <div
          className="body-small mx-3 mt-2.5 rounded-[10px] px-3 py-2 font-medium"
          style={{
            backgroundColor: 'var(--secondary-container)',
            color: 'var(--on-secondary-container)',
          }}
        >
          離線・僅供瀏覽暫存內容
        </div>
      )}

      {/* Articles Grid or Empty States */}
      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
          <Newspaper size={36} style={{ color: 'var(--text-muted)' }} />
          <p className="title-medium mt-3" style={{ color: 'var(--text-primary)' }}>
            {isCrawling
              ? '同步中…'
              : activeFilterCount > 0
                ? '無符合新聞'
                : '尚無新聞'}
          </p>
          {!isCrawling && activeFilterCount > 0 && (
            <button
              type="button"
              onClick={resetAllFeedFilters}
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
          className="grid gap-2.5 px-3 py-2.5 sm:gap-3 sm:px-5 lg:px-6"
          style={{
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 310px), 1fr))',
          }}
        >
          {items.map((item) => (
            <NewsArticleCard
              key={item.article.id}
              item={item}
              highlightTerms={highlightTerms}
              onOpen={(id) => navigate(`/article/${id}`)}
              onToggleRead={(id, nextRead) => void markArticleRead(id, nextRead)}
              onToggleBookmark={requestToggleBookmark}
            />
          ))}
        </div>
      )}
    </div>
  );
};
