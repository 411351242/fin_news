import { formatTaipeiDateTime } from './formatters.ts';

/**
 * GitHub Actions on:schedule 最低允許間隔為 5 分鐘（每日最多 288 次）。
 * 本專案套用最大限制的 80%：288 × 80% = 230 次/日（平均約每 6.26 分鐘觸發一次）。
 */
export const GITHUB_ACTIONS_MAX_DAILY_RUNS = 288;
export const GITHUB_ACTIONS_TARGET_DAILY_RUNS = 230; // ~80% of 288

// 與 .github/workflows/scrape-and-deploy.yml 內兩個 UTC cron 完全同步：
// 1) 14 個 UTC 小時各 10 次 (140 次)
const HIGH_FREQ_UTC_HOURS = new Set([0, 1, 2, 3, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22]);
const HIGH_FREQ_MINUTES = [3, 9, 15, 21, 27, 33, 39, 45, 51, 57];

// 2) 10 個 UTC 小時各 9 次 (90 次) -> 合計 230 次/日 (79.86% ≈ 80%)
const STD_FREQ_MINUTES = [3, 10, 17, 24, 31, 38, 45, 52, 58];

export interface NextScheduledUpdateInfo {
  nextEpochMs: number;
  taipeiDateTime: string;
  taipeiTimeOnly: string;
  minutesUntil: number;
}

export function getNextScheduledUpdateTaipei(nowMs = Date.now()): NextScheduledUpdateInfo {
  const base = new Date(nowMs);
  // Start checking from the next whole UTC minute
  const startUtcMs = Date.UTC(
    base.getUTCFullYear(),
    base.getUTCMonth(),
    base.getUTCDate(),
    base.getUTCHours(),
    base.getUTCMinutes() + 1,
    0,
    0,
  );

  // Search up to 180 minutes ahead (more than enough since max gap is ~7 minutes)
  let nextEpochMs = startUtcMs + 6 * 60_000;
  for (let offsetMin = 0; offsetMin <= 180; offsetMin++) {
    const candidateMs = startUtcMs + offsetMin * 60_000;
    const d = new Date(candidateMs);
    const utcHour = d.getUTCHours();
    const utcMin = d.getUTCMinutes();
    const minutesList = HIGH_FREQ_UTC_HOURS.has(utcHour)
      ? HIGH_FREQ_MINUTES
      : STD_FREQ_MINUTES;
    if (minutesList.includes(utcMin)) {
      nextEpochMs = candidateMs;
      break;
    }
  }

  const taipeiDateTime = formatTaipeiDateTime(nextEpochMs);
  const taipeiTimeOnly = taipeiDateTime.split(' ')[1] ?? taipeiDateTime;
  const minutesUntil = Math.max(1, Math.ceil((nextEpochMs - nowMs) / 60_000));

  return {
    nextEpochMs,
    taipeiDateTime,
    taipeiTimeOnly,
    minutesUntil,
  };
}
