import React, { useEffect, useState } from 'react';
import { Clock, ExternalLink, Rss } from 'lucide-react';
import { useFinPulseStore } from '../hooks/useFinPulseStore.tsx';
import { formatRelativeTime, formatTaipeiDateTime } from '../lib/formatters.ts';
import { getNextScheduledUpdateTaipei } from '../lib/schedule.ts';
import { sanitizeExternalHref } from './HighlightText.tsx';

function extractHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export const SourcesView: React.FC = () => {
  const { sources, preferences } = useFinPulseStore();
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const nextUpdate = getNextScheduledUpdateTaipei(nowMs);

  return (
    <div className="space-y-4 px-3 py-4 pb-20 sm:px-5 lg:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="headline-medium" style={{ color: 'var(--text-primary)' }}>
          新聞來源 ({sources.length})
        </h1>
      </div>

      {/* Compact Schedule Summary */}
      <section
        className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] px-4 py-3"
        style={{
          backgroundColor: 'var(--surface)',
          border: '0.8px solid color-mix(in srgb, var(--outline) 35%, transparent)',
        }}
      >
        <div className="flex items-center gap-2">
          <Clock size={16} style={{ color: 'var(--primary)' }} />
          <span className="title-small" style={{ color: 'var(--text-primary)' }}>
            下次 {nextUpdate.taipeiDateTime} TST ({nextUpdate.minutesUntil} 分後)
          </span>
        </div>
        <span className="label-small" style={{ color: 'var(--text-muted)' }}>
          {preferences.lastCrawlTimestamp > 0
            ? `上次 ${formatTaipeiDateTime(preferences.lastCrawlTimestamp)} TST`
            : '尚未同步'}
        </span>
      </section>

      {/* Read-only Source List */}
      <section
        className="grid gap-2.5 sm:gap-3"
        style={{
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 310px), 1fr))',
        }}
      >
        {sources.map((src) => {
          const host = extractHostname(src.siteUrl);
          let statusText = '待同步';
          let isError = false;
          if (src.lastError) {
            statusText = `異常：${src.lastError}`;
            isError = true;
          } else if (src.lastCrawledAt) {
            statusText = `${src.lastArticleCount} 篇 · ${formatRelativeTime(src.lastCrawledAt)}`;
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
              <div className="flex items-center justify-between gap-2">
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
                      className="label-small mt-1 truncate"
                      style={{ color: isError ? 'var(--error)' : 'var(--text-muted)' }}
                    >
                      {host ? `${host} · ` : ''}
                      {statusText}
                    </p>
                  </div>
                </div>

                <a
                  href={sanitizeExternalHref(src.siteUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`前往 ${src.name}`}
                  title={src.siteUrl}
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
