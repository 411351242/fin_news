import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ALargeSmall,
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  Share2,
} from 'lucide-react';
import { useFinPulseStore } from '../hooks/useFinPulseStore.tsx';
import { formatTaipeiDateTime } from '../lib/formatters.ts';
import { sanitizeExternalHref } from './HighlightText.tsx';

const FONT_PRESETS = [
  { label: '小', scale: 0.9 },
  { label: '標準', scale: 1.0 },
  { label: '大', scale: 1.15 },
  { label: '特大', scale: 1.3 },
] as const;

export const ReaderView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const {
    isOnline,
    articles,
    preferences,
    feedState,
    markArticleRead,
    requestToggleBookmark,
    getSessionExtracted,
    extractArticleContent,
    setReaderFontScale,
    showSnackbar,
  } = useFinPulseStore();

  const article = useMemo(
    () => articles.find((a) => a.id === id),
    [articles, id],
  );

  const [showFontBar, setShowFontBar] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [fullContent, setFullContent] = useState<string | null>(null);
  const [transientImageUrl, setTransientImageUrl] = useState<string | null>(null);
  const [extractionError, setExtractionError] = useState<string | null>(null);
  const [coverFailed, setCoverFailed] = useState(false);

  // Touch drag swipe state
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);

  const currentIdx = useMemo(
    () => feedState.items.findIndex((item) => item.article.id === id),
    [feedState.items, id],
  );

  const previousArticleId =
    currentIdx > 0 ? feedState.items[currentIdx - 1].article.id : null;
  const nextArticleId =
    currentIdx >= 0 && currentIdx < feedState.items.length - 1
      ? feedState.items[currentIdx + 1].article.id
      : null;

  // Mark as read on entry & extract full article
  useEffect(() => {
    if (!article) return;
    setCoverFailed(false);
    setDragOffsetX(0);

    if (!article.isRead) {
      void markArticleRead(article.id, true);
    }

    const cached = getSessionExtracted(article.id);
    if (cached) {
      setFullContent(cached.fullText);
      setTransientImageUrl(cached.imageUrl);
      setExtractionError(null);
      setIsExtracting(false);
      return;
    }

    setFullContent(null);
    setTransientImageUrl(null);
    setExtractionError(null);

    if (!navigator.onLine) {
      setExtractionError('離線模式');
      return;
    }

    let cancelled = false;
    setIsExtracting(true);
    void extractArticleContent(article).then((res) => {
      if (cancelled) return;
      setIsExtracting(false);
      setFullContent(res.fullText);
      setTransientImageUrl(res.imageUrl);
      setExtractionError(res.error);
    });

    return () => {
      cancelled = true;
    };
  }, [article, extractArticleContent, getSessionExtracted, markArticleRead]);

  // Keyboard navigation ArrowLeft / ArrowRight
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'ArrowLeft' && previousArticleId) {
        navigate(`/article/${previousArticleId}`);
      } else if (e.key === 'ArrowRight' && nextArticleId) {
        navigate(`/article/${nextArticleId}`);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate, nextArticleId, previousArticleId]);

  const handleShare = async () => {
    if (!article) return;
    const shareText = `${article.title}\n${article.url}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: article.title,
          text: shareText,
          url: article.url,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      showSnackbar('已複製新聞連結');
    } catch {
      showSnackbar('無法複製連結');
    }
  };

  if (!article) {
    return (
      <div className="mx-auto max-w-2xl px-5 py-12 text-center">
        <p className="title-large" style={{ color: 'var(--text-primary)' }}>
          找不到該篇新聞
        </p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="label-large mt-4 min-h-[48px] rounded-[10px] px-5"
          style={{
            backgroundColor: 'var(--primary)',
            color: 'var(--on-primary)',
          }}
        >
          返回
        </button>
      </div>
    );
  }

  const displayBody = fullContent || article.summary;
  const displayCover = (transientImageUrl || article.imageUrl) && !coverFailed
    ? transientImageUrl || article.imageUrl
    : null;

  const matchedKeywords = preferences.keywords.filter((kw) => {
    const haystack = `${article.title}\n${article.summary}\n${displayBody}`.toLowerCase();
    return haystack.includes(kw.toLowerCase());
  });

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null || touchStartYRef.current === null) return;
    const dx = e.touches[0].clientX - touchStartXRef.current;
    const dy = e.touches[0].clientY - touchStartYRef.current;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 10) {
      const clamped = Math.max(-160, Math.min(160, dx));
      setDragOffsetX(clamped);
    }
  };

  const handleTouchEnd = () => {
    if (Math.abs(dragOffsetX) > 88) {
      if (dragOffsetX > 0 && previousArticleId) {
        navigate(`/article/${previousArticleId}`);
      } else if (dragOffsetX < 0 && nextArticleId) {
        navigate(`/article/${nextArticleId}`);
      }
    }
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    setDragOffsetX(0);
  };

  const swipeHintLabel =
    Math.abs(dragOffsetX) > 20
      ? dragOffsetX > 0
        ? previousArticleId
          ? '上一篇'
          : '第一篇'
        : nextArticleId
          ? '下一篇'
          : '最後一篇'
      : null;

  const fontScale = preferences.readerFontScale;

  return (
    <div
      className="min-h-dvh w-full pb-12"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* Top Toolbar */}
      <header
        className="sticky top-0 z-20 border-b"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'color-mix(in srgb, var(--outline) 35%, transparent)',
        }}
      >
        <div className="mx-auto flex w-full max-w-[clamp(760px,78vw,1280px)] items-center justify-between gap-2 px-3 py-1.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/')}
              aria-label="返回新聞總覽"
              className="flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-[10px] transition-colors"
              style={{ color: 'var(--text-primary)' }}
            >
              <ArrowLeft size={20} />
            </button>
            <span
              className="title-small truncate"
              style={{ color: 'var(--text-primary)' }}
            >
              {article.sourceName || '財經報導'}
            </span>
            {currentIdx >= 0 && (
              <span
                className="label-small shrink-0 rounded-[6px] px-2 py-0.5"
                style={{
                  backgroundColor: 'var(--surface-container)',
                  color: 'var(--text-muted)',
                }}
              >
                {currentIdx + 1} / {feedState.items.length}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center">
            <button
              type="button"
              onClick={() => setShowFontBar((v) => !v)}
              aria-label="調整閱讀字體大小"
              className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-[10px]"
              style={{
                color: showFontBar ? 'var(--primary)' : 'var(--text-primary)',
              }}
            >
              <ALargeSmall size={20} />
            </button>
            <button
              type="button"
              onClick={() => requestToggleBookmark(article)}
              aria-label={article.isBookmarked ? '解除收藏' : '加入收藏'}
              className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-[10px]"
              style={{
                color: article.isBookmarked ? 'var(--secondary)' : 'var(--text-primary)',
              }}
            >
              <Bookmark
                size={20}
                style={{
                  fill: article.isBookmarked ? 'var(--secondary)' : 'none',
                }}
              />
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              aria-label="分享文章"
              className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-[10px]"
              style={{ color: 'var(--text-primary)' }}
            >
              <Share2 size={19} />
            </button>
          </div>
        </div>

        {/* ReaderFontSizeBar */}
        {showFontBar && (
          <div
            className="mx-auto flex w-full max-w-[clamp(760px,78vw,1280px)] items-center justify-between gap-2 border-t px-4 py-2 sm:px-5"
            style={{
              borderColor: 'color-mix(in srgb, var(--outline) 30%, transparent)',
              backgroundColor: 'var(--surface-container)',
            }}
          >
            <span className="label-large" style={{ color: 'var(--text-muted)' }}>
              字級
            </span>
            <div className="flex items-center gap-2">
              {FONT_PRESETS.map((preset) => {
                const active = Math.abs(fontScale - preset.scale) < 0.04;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setReaderFontScale(preset.scale)}
                    className="label-medium min-h-[40px] min-w-[48px] whitespace-nowrap rounded-[8px] px-3 transition-colors"
                    style={{
                      backgroundColor: active
                        ? 'var(--primary-container)'
                        : 'var(--surface)',
                      color: active
                        ? 'var(--on-primary-container)'
                        : 'var(--text-primary)',
                    }}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Swipe Direction Floating Pill */}
      {swipeHintLabel && (
        <div className="pointer-events-none fixed inset-x-0 top-20 z-30 flex justify-center">
          <div
            className="label-large rounded-full px-4 py-2 shadow-lg"
            style={{
              backgroundColor: 'var(--primary-container)',
              color: 'var(--on-primary-container)',
            }}
          >
            {swipeHintLabel}
          </div>
        </div>
      )}

      {/* Article Body */}
      <main
        className="mx-auto w-full max-w-[clamp(720px,72vw,1160px)] px-4 py-3 sm:px-6 sm:py-5"
        style={{
          transform: `translateX(${dragOffsetX * 0.35}px)`,
          transition: dragOffsetX === 0 ? 'transform 180ms ease-out' : 'none',
        }}
      >
        {/* Status Row */}
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="label-medium rounded-[6px] px-2 py-0.5 font-semibold"
            style={{
              backgroundColor: 'var(--primary-container)',
              color: 'var(--on-primary-container)',
            }}
          >
            {article.sourceCategory || '財經快訊'}
          </span>
          <span className="label-medium" style={{ color: 'var(--text-muted)' }}>
            {formatTaipeiDateTime(article.publishedAt)} TST
          </span>
          {!isOnline && (
            <span
              className="label-medium rounded-[6px] px-2 py-0.5 font-semibold"
              style={{
                backgroundColor: 'var(--secondary-container)',
                color: 'var(--on-secondary-container)',
              }}
            >
              離線摘要
            </span>
          )}
          {isExtracting && (
            <span
              className="label-medium inline-flex items-center gap-1"
              style={{ color: 'var(--primary)' }}
            >
              <Loader2 size={13} className="animate-spin" />
              <span>載入中…</span>
            </span>
          )}
        </div>

        {/* Title */}
        <h1
          className="mt-3 font-bold"
          style={{
            fontSize: `calc(clamp(20px, 1.4vw + 14px, 28px) * ${fontScale})`,
            lineHeight: 1.35,
            color: 'var(--text-primary)',
            textWrap: 'balance',
          }}
        >
          {article.title}
        </h1>

        {/* Matched Keywords */}
        {matchedKeywords.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {matchedKeywords.map((kw) => (
              <span
                key={kw}
                className="label-medium rounded-[6px] px-2 py-0.5 font-semibold"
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

        {/* Cover Image */}
        {displayCover && (
          <img
            src={displayCover}
            alt={article.title}
            referrerPolicy="no-referrer"
            onError={() => setCoverFailed(true)}
            className="mt-4 aspect-[16/9] max-h-[45dvh] w-full rounded-[16px] object-cover"
          />
        )}

        {/* Paragraphs */}
        <div className="mt-5 space-y-4">
          {displayBody
            .split('\n\n')
            .map((p) => p.trim())
            .filter(Boolean)
            .map((paragraph, idx) => (
              <p
                key={idx}
                style={{
                  fontSize: `calc(clamp(15px, 0.35vw + 13.5px, 18px) * ${fontScale})`,
                  lineHeight: 1.6,
                  color: 'var(--text-primary)',
                }}
              >
                {paragraph}
              </p>
            ))}
        </div>

        {/* Summary Fallback Notice (only when only a short blurb is available) */}
        {!fullContent && extractionError && article.summary.length < 260 && (
          <div
            className="body-small mt-5 rounded-[12px] p-3.5"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--surface-variant) 65%, transparent)',
              color: 'var(--text-muted)',
            }}
          >
            {extractionError}
          </div>
        )}

        {/* Full-Width External Link Button */}
        <a
          href={sanitizeExternalHref(article.url)}
          target="_blank"
          rel="noopener noreferrer"
          className="label-large mt-6 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] border px-4 py-2.5 transition-colors hover:opacity-90"
          style={{
            borderColor: 'var(--outline)',
            color: 'var(--primary)',
            backgroundColor: 'var(--surface)',
          }}
        >
          <ExternalLink size={16} />
          <span>開啟原文</span>
        </a>

        {/* Previous / Next Navigation Controls */}
        {(previousArticleId || nextArticleId) && (
          <div className="mt-5 flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={!previousArticleId}
              onClick={() =>
                previousArticleId && navigate(`/article/${previousArticleId}`)
              }
              className="label-large inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-[12px] px-4 disabled:opacity-40"
              style={{
                backgroundColor: 'var(--surface-container)',
                color: 'var(--text-primary)',
              }}
            >
              <ChevronLeft size={16} />
              <span>上一篇</span>
            </button>
            <button
              type="button"
              disabled={!nextArticleId}
              onClick={() => nextArticleId && navigate(`/article/${nextArticleId}`)}
              className="label-large inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-[12px] px-4 disabled:opacity-40"
              style={{
                backgroundColor: 'var(--surface-container)',
                color: 'var(--text-primary)',
              }}
            >
              <span>下一篇</span>
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </main>
    </div>
  );
};
