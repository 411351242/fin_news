import React, { useEffect, useState } from 'react';
import { Clock, ExternalLink, Lock, Rss } from 'lucide-react';
import { useFinPulseStore } from '../hooks/useFinPulseStore.tsx';
import { formatRelativeTime, formatTaipeiDateTime } from '../lib/formatters.ts';
import {
  GITHUB_ACTIONS_MAX_DAILY_RUNS,
  GITHUB_ACTIONS_TARGET_DAILY_RUNS,
  getNextScheduledUpdateTaipei,
} from '../lib/schedule.ts';
import { sanitizeExternalHref } from './HighlightText.tsx';

export const SourcesView: React.FC = () => {
  const { sources, preferences } = useFinPulseStore();
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const nextUpdate = getNextScheduledUpdateTaipei(nowMs);

  return (
    <div className="space-y-4 px-3 py-4 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="headline-medium" style={{ color: 'var(--text-primary)' }}>
          新聞來源 ({sources.length})
        </h1>
        <span
          className="label-medium inline-flex items-center gap-1.5"
          style={{ color: 'var(--text-muted)' }}
        >
          <Lock size={14} />
          <span>僅供瀏覽・全部預設開啟</span>
        </span>
      </div>

      {/* Read-only Schedule & Governance Summary */}
      <section
        className="rounded-[16px] p-4"
        style={{
          backgroundColor: 'var(--surface)',
          border: '0.8px solid color-mix(in srgb, var(--outline) 35%, transparent)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock size={17} style={{ color: 'var(--primary)' }} />
            <span className="title-small" style={{ color: 'var(--text-primary)' }}>
              下次更新：{nextUpdate.taipeiDateTime} TST（約 {nextUpdate.minutesUntil} 分鐘後）
            </span>
          </div>
          <span className="label-small" style={{ color: 'var(--text-muted)' }}>
            排程上限 80%（每日 {GITHUB_ACTIONS_TARGET_DAILY_RUNS} / {GITHUB_ACTIONS_MAX_DAILY_RUNS} 次）
          </span>
        </div>
        <p className="body-small mt-2" style={{ color: 'var(--text-muted)' }}>
          所有追蹤的新聞來源皆由網站管理員統一設定並固定維持開啟，不開放訪客新增、停用或修改；上次全站資料更新時間：
          {preferences.lastCrawlTimestamp > 0
            ? `${formatTaipeiDateTime(preferences.lastCrawlTimestamp)} TST`
            : '等待首次同步'}
          。
        </p>
      </section>

      {/* Read-only Source List */}
      <section className="grid gap-2.5 sm:grid-cols-2">
        {sources.map((src) => {
          let statusText = '等待同步';
          let isError = false;
          if (src.lastError) {
            statusText = `上次異常：${src.lastError}`;
            isError = true;
          } else if (src.lastCrawledAt) {
            statusText = `已開啟 ・ 上次抓取 ${src.lastArticleCount} 篇 ・ ${formatRelativeTime(src.lastCrawledAt)}`;
          } else {
            statusText = '已開啟 ・ 等待排程同步';
          }

          return (
            <div
              key={src.id}
              className="rounded-[14px]"
              style={{
                backgroundColor: 'var(--surface)',
                padding: '12px 14px',
                border: '0.8px solid color-mix(in srgb, var(--outline) 35%, transparent)',
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  <Rss
                    size={18}
                    className="mt-0.5 shrink-0"
                    style={{ color: 'var(--primary)' }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="title-medium truncate"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {src.name}
                      </span>
                      <span
                        className="label-small"
                        style={{ color: 'var(--primary)' }}
                      >
                        {src.category}
                      </span>
                    </div>
                    <p
                      className="body-small mt-1 truncate"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {src.feedUrl}
                    </p>
                    <p
                      className="label-small mt-1.5"
                      style={{ color: isError ? 'var(--error)' : 'var(--text-muted)' }}
                    >
                      {statusText}
                    </p>
                  </div>
                </div>

                <a
                  href={sanitizeExternalHref(src.siteUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`前往 ${src.name} 官方網站`}
                  title={`前往 ${src.name} 官方網站`}
                  className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[10px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <ExternalLink size={17} />
                </a>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
};
