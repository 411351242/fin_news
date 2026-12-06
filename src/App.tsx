import React from 'react';
import {
  HashRouter,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import {
  ArrowUp,
  Landmark,
  Moon,
  Newspaper,
  Rss,
  Sun,
} from 'lucide-react';
import { ExchangeView } from './components/ExchangeView.tsx';
import { FeedView } from './components/FeedView.tsx';
import { ReaderView } from './components/ReaderView.tsx';
import { SourcesView } from './components/SourcesView.tsx';
import { FinPulseProvider, useFinPulseStore } from './hooks/useFinPulseStore.tsx';

const NAV_ITEMS = [
  { to: '/', label: '新聞總覽', icon: Newspaper },
  { to: '/exchanges', label: '交易所公告', icon: Landmark },
  { to: '/sources', label: '新聞來源', icon: Rss },
] as const;

const AppShell: React.FC = () => {
  const location = useLocation();
  const isReaderRoute = location.pathname.startsWith('/article/');

  const {
    preferences,
    setThemeMode,
    snackbarMessage,
    pendingUnbookmarkArticle,
    confirmUnbookmark,
    cancelUnbookmark,
  } = useFinPulseStore();

  const isDark = preferences.themeMode === 'dark';
  const [showScrollTop, setShowScrollTop] = React.useState(false);

  React.useEffect(() => {
    const handleScroll = () => {
      setShowScrollTop(window.scrollY > 120);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [location.pathname]);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div
      className="min-h-dvh w-full"
      style={{
        backgroundColor: 'var(--bg)',
        color: 'var(--text-primary)',
      }}
    >
      {/* Desktop / Tablet NavigationRail (width 80px at >= 600px, hidden on /article/:id) */}
      {!isReaderRoute && (
        <aside
          aria-label="主導覽側邊列"
          className="fixed inset-y-0 left-0 z-30 hidden w-[80px] flex-col items-center gap-2 border-r py-4 min-[600px]:flex"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'color-mix(in srgb, var(--outline) 35%, transparent)',
          }}
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className="flex min-h-[56px] w-[68px] flex-col items-center justify-center gap-1 rounded-[12px] px-1 py-1.5 text-center transition-colors"
                style={({ isActive }) => ({
                  backgroundColor: isActive
                    ? 'var(--primary-container)'
                    : 'transparent',
                  color: isActive
                    ? 'var(--on-primary-container)'
                    : 'var(--text-muted)',
                })}
              >
                <Icon size={20} />
                <span className="label-small leading-tight">{item.label}</span>
              </NavLink>
            );
          })}

          <button
            type="button"
            role="switch"
            aria-checked={isDark}
            aria-label={isDark ? '切換為明亮顯示風格' : '切換為深暗顯示風格'}
            title={isDark ? '顯示風格：深暗（點擊切換為明亮）' : '顯示風格：明亮（點擊切換為深暗）'}
            onClick={() => setThemeMode(isDark ? 'light' : 'dark')}
            className="mt-auto flex min-h-[56px] w-[68px] flex-col items-center justify-center gap-1 rounded-[12px] px-1 py-1.5 text-center transition-colors hover:opacity-90"
            style={{
              backgroundColor: 'var(--surface-container)',
              color: 'var(--text-primary)',
            }}
          >
            {isDark ? (
              <Moon size={20} style={{ color: 'var(--primary)' }} />
            ) : (
              <Sun size={20} style={{ color: 'var(--secondary)' }} />
            )}
            <span className="label-small leading-tight">
              {isDark ? '深暗' : '明亮'}
            </span>
          </button>
        </aside>
      )}

      {/* Main Content Container */}
      <div
        className={
          !isReaderRoute
            ? 'w-full pb-[72px] min-[600px]:pb-0 min-[600px]:pl-[80px]'
            : 'w-full'
        }
      >
        <div className="w-full min-w-0">
          <Routes>
            <Route path="/" element={<FeedView />} />
            <Route path="/exchanges" element={<ExchangeView />} />
            <Route path="/sources" element={<SourcesView />} />
            <Route path="/article/:id" element={<ReaderView />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </div>

      {/* Mobile Bottom NavigationBar (< 600px, height 64px, hidden on /article/:id) */}
      {!isReaderRoute && (
        <nav
          aria-label="底部主導覽列"
          className="fixed inset-x-0 bottom-0 z-30 flex h-[64px] items-center border-t min-[600px]:hidden"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'color-mix(in srgb, var(--outline) 35%, transparent)',
          }}
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className="flex h-full flex-1 flex-col items-center justify-center gap-0.5 transition-colors"
                style={({ isActive }) => ({
                  color: isActive ? 'var(--primary)' : 'var(--text-muted)',
                })}
              >
                <Icon size={20} />
                <span className="label-small whitespace-nowrap">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      )}

      {/* Scroll to Top Button */}
      {showScrollTop && (
        <button
          type="button"
          onClick={scrollToTop}
          aria-label="回到頁面最上方"
          title="回到頁面最上方"
          className={`fixed z-40 inline-flex h-[46px] w-[46px] items-center justify-center rounded-[14px] border shadow-md transition-transform hover:scale-[1.04] active:scale-[0.97] ${
            !isReaderRoute
              ? 'bottom-[128px] right-3 min-[600px]:bottom-5 min-[600px]:right-5'
              : 'bottom-[70px] right-4'
          }`}
          style={{
            backgroundColor: 'var(--surface-high)',
            borderColor: 'color-mix(in srgb, var(--outline) 60%, transparent)',
            color: 'var(--text-primary)',
          }}
        >
          <ArrowUp size={20} style={{ color: 'var(--primary)' }} />
        </button>
      )}

      {/* Fallback Theme Switcher when NavigationRail aside is hidden (mobile <600px or /article/:id) */}
      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        aria-label={isDark ? '切換為明亮顯示風格' : '切換為深暗顯示風格'}
        title={isDark ? '顯示風格：深暗（點擊切換為明亮）' : '顯示風格：明亮（點擊切換為深暗）'}
        onClick={() => setThemeMode(isDark ? 'light' : 'dark')}
        className={`fixed z-40 inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3 shadow-md transition-transform hover:scale-[1.03] active:scale-[0.98] ${
          !isReaderRoute
            ? 'bottom-[74px] right-3 min-[600px]:hidden'
            : 'bottom-4 right-4'
        }`}
        style={{
          backgroundColor: 'var(--surface-high)',
          borderColor: 'color-mix(in srgb, var(--outline) 60%, transparent)',
          color: 'var(--text-primary)',
        }}
      >
        {isDark ? (
          <Moon size={17} style={{ color: 'var(--primary)' }} />
        ) : (
          <Sun size={17} style={{ color: 'var(--secondary)' }} />
        )}
        <span className="label-medium whitespace-nowrap">
          {isDark ? '深暗' : '明亮'}
        </span>
      </button>

      {/* Global Snackbar */}
      {snackbarMessage && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-1/2 z-50 -translate-x-1/2 rounded-[12px] px-4 py-2.5 shadow-lg ${
            !isReaderRoute
              ? 'bottom-[126px] min-[600px]:bottom-4'
              : 'bottom-16'
          }`}
          style={{
            backgroundColor: 'var(--surface-highest)',
            color: 'var(--text-primary)',
            border: '0.8px solid var(--outline)',
          }}
        >
          <span className="body-medium block max-w-[calc(100vw-2rem)] text-center">
            {snackbarMessage}
          </span>
        </div>
      )}

      {/* Global Unbookmark Confirmation Dialog */}
      {pendingUnbookmarkArticle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={cancelUnbookmark}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88dvh] w-full max-w-[min(92vw,400px)] overflow-y-auto rounded-[22px] p-5 shadow-xl"
            style={{
              backgroundColor: 'var(--surface)',
              border: '1px solid var(--outline)',
            }}
          >
            <h2 className="title-large" style={{ color: 'var(--text-primary)' }}>
              解除收藏
            </h2>
            <p className="body-medium mt-2" style={{ color: 'var(--text-muted)' }}>
              確定解除收藏「{pendingUnbookmarkArticle.title}」？
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={cancelUnbookmark}
                className="label-large min-h-[48px] rounded-[10px] px-4"
                style={{ color: 'var(--text-muted)' }}
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void confirmUnbookmark()}
                className="label-large min-h-[48px] rounded-[10px] px-4"
                style={{
                  backgroundColor: 'var(--error)',
                  color: 'var(--on-error)',
                }}
              >
                確認解除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <FinPulseProvider>
      <HashRouter>
        <AppShell />
      </HashRouter>
    </FinPulseProvider>
  );
}
