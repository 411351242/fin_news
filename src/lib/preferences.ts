import type { ThemeMode, UserPreferences } from '../types/finpulse.ts';

const PREFS_KEY = 'finpulse_prefs_v1';

export const DEFAULT_PREFERENCES: UserPreferences = {
  keywords: [],
  watchedSourceIds: [],
  autoCrawlIntervalHours: 6,
  lastCrawlTimestamp: 0,
  maxArticlesPerSource: 5,
  sourceCatalogVersion: 0,
  appLaunchGeneration: 1,
  themeMode: 'dark',
  readerFontScale: 1.0,
};

export function clampMaxArticlesPerSource(val: number): number {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n)) return 5;
  return Math.max(5, Math.min(500, n));
}

export function clampReaderFontScale(val: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 1.0;
  return Math.max(0.85, Math.min(1.4, Math.round(n * 100) / 100));
}

export function applyThemeMode(theme: ThemeMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme;
  }
}

export function loadPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) {
      applyThemeMode(DEFAULT_PREFERENCES.themeMode);
      return { ...DEFAULT_PREFERENCES };
    }
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    const interval = parsed.autoCrawlIntervalHours;
    const validInterval: 0 | 6 | 12 | 24 =
      interval === 0 || interval === 6 || interval === 12 || interval === 24
        ? interval
        : 6;
    const themeMode: ThemeMode =
      parsed.themeMode === 'light' || parsed.themeMode === 'dark'
        ? parsed.themeMode
        : 'dark';

    const prefs: UserPreferences = {
      keywords: Array.isArray(parsed.keywords)
        ? Array.from(new Set(parsed.keywords.map((k) => String(k).trim()).filter(Boolean)))
        : [],
      watchedSourceIds: Array.isArray(parsed.watchedSourceIds)
        ? Array.from(new Set(parsed.watchedSourceIds.map((id) => String(id).trim()).filter(Boolean)))
        : [],
      autoCrawlIntervalHours: validInterval,
      lastCrawlTimestamp: Number(parsed.lastCrawlTimestamp) || 0,
      maxArticlesPerSource: clampMaxArticlesPerSource(parsed.maxArticlesPerSource ?? 5),
      sourceCatalogVersion: Number(parsed.sourceCatalogVersion) || 0,
      appLaunchGeneration: Math.max(1, Math.floor(Number(parsed.appLaunchGeneration) || 1)),
      themeMode,
      readerFontScale: clampReaderFontScale(parsed.readerFontScale ?? 1.0),
    };
    applyThemeMode(prefs.themeMode);
    return prefs;
  } catch {
    applyThemeMode(DEFAULT_PREFERENCES.themeMode);
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(prefs: UserPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore quota issues
  }
  applyThemeMode(prefs.themeMode);
}
