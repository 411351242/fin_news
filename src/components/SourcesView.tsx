import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Rss,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useFinPulseStore } from '../hooks/useFinPulseStore.tsx';
import { formatRelativeTime } from '../lib/formatters.ts';
import type { NewsSource } from '../types/finpulse.ts';

const RECOMMENDED_KEYWORDS = [
  '0050',
  '輝達',
  '降息',
  '航運',
  '蘋果',
  '比特幣',
  '台幣',
  '黃金',
] as const;

export const SourcesView: React.FC = () => {
  const navigate = useNavigate();
  const {
    preferences,
    sources,
    feedState,
    addKeyword,
    removeKeyword,
    toggleWatchSource,
    toggleSourceEnabled,
    setAllSourcesEnabled,
    saveSource,
    deleteSource,
    restoreSourcesToDefault,
    crawlNewsNow,
  } = useFinPulseStore();

  const [keywordInput, setKeywordInput] = useState('');
  const [editingSource, setEditingSource] = useState<NewsSource | null>(null);
  const [isSourceModalOpen, setIsSourceModalOpen] = useState(false);
  const [formName, setFormName] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formCategory, setFormCategory] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [pendingDeleteSource, setPendingDeleteSource] = useState<NewsSource | null>(
    null,
  );

  const watchedSources = sources.filter((s) =>
    preferences.watchedSourceIds.includes(s.id),
  );
  const enabledCount = sources.filter((s) => s.isEnabled).length;
  const allEnabled = sources.length > 0 && enabledCount === sources.length;
  const allDisabled = enabledCount === 0;

  const availableRecommended = RECOMMENDED_KEYWORDS.filter(
    (kw) => !preferences.keywords.includes(kw),
  );

  const handleAddKeyword = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = keywordInput.trim();
    if (!clean) return;
    addKeyword(clean);
    setKeywordInput('');
  };

  const openAddModal = () => {
    setEditingSource(null);
    setFormName('');
    setFormUrl('');
    setFormCategory('');
    setFormError(null);
    setIsSourceModalOpen(true);
  };

  const openEditModal = (src: NewsSource) => {
    setEditingSource(src);
    setFormName(src.name);
    setFormUrl(src.feedUrl);
    setFormCategory(src.category);
    setFormError(null);
    setIsSourceModalOpen(true);
  };

  const handleSourceFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim();
    const cleanUrl = formUrl.trim();
    if (!cleanName) {
      setFormError('請輸入來源名稱');
      return;
    }
    if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
      setFormError('Feed URL 必須以 http:// 或 https:// 開頭');
      return;
    }
    try {
      new URL(cleanUrl);
    } catch {
      setFormError('請輸入有效的 URL 格式');
      return;
    }

    await saveSource({
      existingId: editingSource?.id,
      name: cleanName,
      feedUrl: cleanUrl,
      category: formCategory,
    });
    setIsSourceModalOpen(false);
  };

  const handleCrawlNow = () => {
    void crawlNewsNow();
    navigate('/');
  };

  return (
    <div className="space-y-4 px-3 py-4 pb-8">
      <h1 className="headline-medium" style={{ color: 'var(--text-primary)' }}>
        新聞來源
      </h1>

      {/* Watchlist Card */}
      <section
        className="rounded-[16px]"
        style={{
          backgroundColor: 'var(--surface)',
          padding: '14px',
          border: '0.8px solid color-mix(in srgb, var(--outline) 35%, transparent)',
        }}
      >
        <h2 className="title-medium" style={{ color: 'var(--text-primary)' }}>
          關注清單（關鍵字 {preferences.keywords.length}・來源 {watchedSources.length}）
        </h2>

        <form onSubmit={handleAddKeyword} className="mt-3 flex items-center gap-2">
          <input
            type="text"
            value={keywordInput}
            onChange={(e) => setKeywordInput(e.target.value)}
            placeholder="關鍵字（如：台積電、降息）"
            className="body-medium h-[46px] min-w-0 flex-1 rounded-[12px] border px-3 outline-none"
            style={{
              backgroundColor: 'var(--surface-container)',
              borderColor: 'color-mix(in srgb, var(--outline) 45%, transparent)',
              color: 'var(--text-primary)',
            }}
          />
          <button
            type="submit"
            className="label-large min-h-[48px] shrink-0 whitespace-nowrap rounded-[10px] px-4"
            style={{
              backgroundColor: 'var(--primary)',
              color: 'var(--on-primary)',
            }}
          >
            新增
          </button>
        </form>

        {/* Active Keywords */}
        {preferences.keywords.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {preferences.keywords.map((kw) => (
              <button
                key={kw}
                type="button"
                onClick={() => removeKeyword(kw)}
                title="點擊移除此關鍵字"
                className="label-medium inline-flex min-h-[38px] items-center gap-1.5 rounded-[8px] px-2.5"
                style={{
                  backgroundColor: 'var(--secondary-container)',
                  color: 'var(--on-secondary-container)',
                }}
              >
                <span>
                  #{kw} ({feedState.keywordCounts[kw] ?? 0})
                </span>
                <X size={13} />
              </button>
            ))}
          </div>
        )}

        {/* Recommended Tags */}
        {availableRecommended.length > 0 && (
          <div className="mt-3">
            <p className="body-small mb-1.5" style={{ color: 'var(--text-muted)' }}>
              推薦標籤
            </p>
            <div className="flex flex-wrap gap-1.5">
              {availableRecommended.map((kw) => (
                <button
                  key={kw}
                  type="button"
                  onClick={() => addKeyword(kw)}
                  className="label-medium inline-flex min-h-[36px] items-center gap-1 rounded-[8px] border px-2.5"
                  style={{
                    backgroundColor: 'var(--surface-container)',
                    borderColor: 'color-mix(in srgb, var(--outline) 40%, transparent)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Plus size={12} />
                  <span>{kw}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Watched Sources */}
        <div className="mt-4 border-t pt-3" style={{ borderColor: 'color-mix(in srgb, var(--outline) 30%, transparent)' }}>
          <p className="title-small" style={{ color: 'var(--text-primary)' }}>
            關注媒體來源 ({watchedSources.length})
          </p>
          {watchedSources.length === 0 ? (
            <p className="body-small mt-1" style={{ color: 'var(--text-muted)' }}>
              尚未加星號關注任何來源，點擊下方來源星號即可加入。
            </p>
          ) : (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {watchedSources.map((src) => (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => toggleWatchSource(src.id)}
                  className="label-medium inline-flex min-h-[36px] items-center gap-1 rounded-[8px] px-2.5"
                  style={{
                    backgroundColor: 'var(--primary-container)',
                    color: 'var(--on-primary-container)',
                  }}
                >
                  <Star size={12} style={{ fill: 'currentColor' }} />
                  <span>{src.name}</span>
                  <X size={12} />
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Sources Management Section */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="title-medium" style={{ color: 'var(--text-primary)' }}>
            新聞來源 ({enabledCount}/{sources.length})
          </h2>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={openAddModal}
              className="label-large inline-flex min-h-[42px] items-center gap-1 whitespace-nowrap rounded-[10px] px-3"
              style={{
                backgroundColor: 'var(--primary)',
                color: 'var(--on-primary)',
              }}
            >
              <Plus size={15} />
              <span>新增來源</span>
            </button>
            <button
              type="button"
              onClick={() => void restoreSourcesToDefault()}
              className="label-large inline-flex min-h-[42px] items-center gap-1 whitespace-nowrap rounded-[10px] px-3"
              style={{
                backgroundColor: 'var(--surface-container)',
                color: 'var(--text-primary)',
              }}
            >
              <RotateCcw size={14} />
              <span>還原預設</span>
            </button>
            <button
              type="button"
              disabled={allEnabled}
              onClick={() => void setAllSourcesEnabled(true)}
              className="label-large min-h-[42px] whitespace-nowrap rounded-[10px] px-3 disabled:opacity-45"
              style={{
                backgroundColor: 'var(--surface-container)',
                color: 'var(--text-primary)',
              }}
            >
              全部開啟
            </button>
            <button
              type="button"
              disabled={allDisabled}
              onClick={() => void setAllSourcesEnabled(false)}
              className="label-large min-h-[42px] whitespace-nowrap rounded-[10px] px-3 disabled:opacity-45"
              style={{
                backgroundColor: 'var(--surface-container)',
                color: 'var(--text-primary)',
              }}
            >
              全部關閉
            </button>
          </div>
        </div>

        {/* Source Cards */}
        <div className="space-y-2">
          {sources.map((src) => {
            const isWatched = preferences.watchedSourceIds.includes(src.id);
            let statusText = '等待同步';
            let isError = false;
            if (!src.isEnabled) {
              statusText = '已停用';
            } else if (src.lastError) {
              statusText = `異常：${src.lastError}`;
              isError = true;
            } else if (src.lastCrawledAt) {
              statusText = `上次抓取 ${src.lastArticleCount} 篇 ・ ${formatRelativeTime(src.lastCrawledAt)}`;
            }

            return (
              <div
                key={src.id}
                className="rounded-[14px]"
                style={{
                  backgroundColor: 'var(--surface)',
                  padding: '10px 12px',
                  border: isWatched
                    ? '1.2px solid color-mix(in srgb, var(--secondary) 55%, transparent)'
                    : '0.8px solid color-mix(in srgb, var(--outline) 35%, transparent)',
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <Rss
                      size={18}
                      className="mt-0.5 shrink-0"
                      style={{ color: src.isEnabled ? 'var(--primary)' : 'var(--text-muted)' }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="title-medium truncate"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {src.name}
                        </span>
                        <span
                          className="label-small rounded-[6px] px-1.5 py-0.5"
                          style={{
                            backgroundColor: 'var(--primary-container)',
                            color: 'var(--on-primary-container)',
                          }}
                        >
                          {src.category}
                        </span>
                      </div>
                      <p
                        className="body-small mt-0.5 truncate"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {src.feedUrl}
                      </p>
                      <p
                        className="label-small mt-1"
                        style={{ color: isError ? 'var(--error)' : 'var(--text-muted)' }}
                      >
                        {statusText}
                      </p>
                    </div>
                  </div>

                  {/* Enable Switch + 3 Action Buttons */}
                  <div className="flex shrink-0 items-center">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={src.isEnabled}
                      aria-label={`切換啟用 ${src.name}`}
                      onClick={() => void toggleSourceEnabled(src.id)}
                      className="relative mr-1 inline-flex h-[28px] w-[48px] shrink-0 items-center rounded-full transition-colors"
                      style={{
                        backgroundColor: src.isEnabled
                          ? 'var(--primary)'
                          : 'var(--surface-highest)',
                      }}
                    >
                      <span
                        className="inline-block h-[22px] w-[22px] rounded-full bg-white transition-transform"
                        style={{
                          transform: src.isEnabled
                            ? 'translateX(23px)'
                            : 'translateX(3px)',
                        }}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleWatchSource(src.id)}
                      aria-label={isWatched ? '取消關注來源' : '關注此來源'}
                      className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-[10px]"
                      style={{
                        color: isWatched ? 'var(--secondary)' : 'var(--text-muted)',
                      }}
                    >
                      <Star
                        size={18}
                        style={{ fill: isWatched ? 'var(--secondary)' : 'none' }}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(src)}
                      aria-label={`編輯 ${src.name}`}
                      className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-[10px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Pencil size={18} />
                    </button>

                    <button
                      type="button"
                      onClick={() => setPendingDeleteSource(src)}
                      aria-label={`刪除 ${src.name}`}
                      className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-[10px]"
                      style={{ color: 'var(--error)' }}
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Button */}
        <button
          type="button"
          onClick={handleCrawlNow}
          className="label-large mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] px-4 py-3"
          style={{
            backgroundColor: 'var(--primary)',
            color: 'var(--on-primary)',
          }}
        >
          <RefreshCw size={16} />
          <span>立即爬取最新新聞</span>
        </button>
      </section>

      {/* Add/Edit Source Modal */}
      {isSourceModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setIsSourceModalOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void handleSourceFormSubmit(e)}
            className="w-full max-w-md rounded-[22px] p-5 shadow-xl"
            style={{
              backgroundColor: 'var(--surface)',
              border: '1px solid var(--outline)',
            }}
          >
            <h2 className="title-large" style={{ color: 'var(--text-primary)' }}>
              {editingSource ? '編輯新聞來源' : '新增新聞來源'}
            </h2>

            <div className="mt-4 space-y-3">
              <div>
                <label className="body-small block mb-1" style={{ color: 'var(--text-muted)' }}>
                  來源名稱
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="body-medium h-[44px] w-full rounded-[10px] border px-3 outline-none"
                  style={{
                    backgroundColor: 'var(--surface-container)',
                    borderColor: 'var(--outline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div>
                <label className="body-small block mb-1" style={{ color: 'var(--text-muted)' }}>
                  Feed URL (RSS / JSON / 網頁)
                </label>
                <input
                  type="url"
                  value={formUrl}
                  onChange={(e) => setFormUrl(e.target.value)}
                  placeholder="https://..."
                  className="body-medium h-[44px] w-full rounded-[10px] border px-3 outline-none"
                  style={{
                    backgroundColor: 'var(--surface-container)',
                    borderColor: 'var(--outline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div>
                <label className="body-small block mb-1" style={{ color: 'var(--text-muted)' }}>
                  分類（選填，留空為自訂來源）
                </label>
                <input
                  type="text"
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value)}
                  placeholder="自訂來源"
                  className="body-medium h-[44px] w-full rounded-[10px] border px-3 outline-none"
                  style={{
                    backgroundColor: 'var(--surface-container)',
                    borderColor: 'var(--outline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              {formError && (
                <p className="body-small" style={{ color: 'var(--error)' }}>
                  {formError}
                </p>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsSourceModalOpen(false)}
                className="label-large min-h-[48px] rounded-[10px] px-4"
                style={{ color: 'var(--text-muted)' }}
              >
                取消
              </button>
              <button
                type="submit"
                className="label-large min-h-[48px] rounded-[10px] px-5"
                style={{
                  backgroundColor: 'var(--primary)',
                  color: 'var(--on-primary)',
                }}
              >
                儲存
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Source Confirm Modal */}
      {pendingDeleteSource && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setPendingDeleteSource(null)}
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
              刪除新聞來源
            </h2>
            <p className="body-medium mt-2" style={{ color: 'var(--text-muted)' }}>
              確定刪除「{pendingDeleteSource.name}」？相關暫存新聞將一併移除（已收藏文章會保留）。
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteSource(null)}
                className="label-large min-h-[48px] rounded-[10px] px-4"
                style={{ color: 'var(--text-muted)' }}
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetId = pendingDeleteSource.id;
                  setPendingDeleteSource(null);
                  void deleteSource(targetId);
                }}
                className="label-large min-h-[48px] rounded-[10px] px-4"
                style={{
                  backgroundColor: 'var(--error)',
                  color: 'var(--on-error)',
                }}
              >
                確認刪除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
