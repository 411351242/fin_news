import React from 'react';
import {
  HashRouter,
  NavLink,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import {
  Landmark,
  Newspaper,
  Settings,
  SlidersHorizontal,
} from 'lucide-react';
import { ExchangeView } from './components/ExchangeView.tsx';
import { FeedView } from './components/FeedView.tsx';
import { ReaderView } from './components/ReaderView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { SourcesView } from './components/SourcesView.tsx';
import { FinPulseProvider, useFinPulseStore } from './hooks/useFinPulseStore.tsx';

const NAV_ITEMS = [
  { to: '/', label: '新聞總覽', icon: Newspaper },
  { to: '/exchanges', label: '交易所公告', icon: Landmark },
  { to: '/sources', label: '新聞來源', icon: SlidersHorizontal },
  { to: '/settings', label: '設定', icon: Settings },
] as const;

const AppShell: React.FC = () => {
  const location = useLocation();
  const isReaderRoute = location.pathname.startsWith('/article/');

  const {
    snackbarMessage,
    pendingUnbookmarkArticle,
    confirmUnbookmark,
    cancelUnbookmark,
  } = useFinPulseStore();

  return (
    <div
      className="min-h-screen"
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
        </aside>
      )}

      {/* Main Content Container */}
      <div
        className={
          !isReaderRoute
            ? 'pb-[72px] min-[600px]:pb-0 min-[600px]:pl-[80px]'
            : ''
        }
      >
        <div className="mx-auto w-full max-w-[1100px]">
          <Routes>
            <Route path="/" element={<FeedView />} />
            <Route path="/exchanges" element={<ExchangeView />} />
            <Route path="/sources" element={<SourcesView />} />
            <Route path="/settings" element={<SettingsView />} />
            <Route path="/article/:id" element={<ReaderView />} />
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

      {/* Global Snackbar */}
      {snackbarMessage && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-1/2 z-50 -translate-x-1/2 rounded-[12px] px-4 py-2.5 shadow-lg ${
            !isReaderRoute
              ? 'bottom-[72px] min-[600px]:bottom-4'
              : 'bottom-4'
          }`}
          style={{
            backgroundColor: 'var(--surface-highest)',
            color: 'var(--text-primary)',
            border: '0.8px solid var(--outline)',
          }}
        >
          <span className="body-medium whitespace-nowrap">{snackbarMessage}</span>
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
            className="w-full max-w-sm rounded-[22px] p-5 shadow-xl"
            style={{
              backgroundColor: 'var(--surface)',
              border: '1px solid var(--outline)',
            }}
          >
            <h2 className="title-large" style={{ color: 'var(--text-primary)' }}>
              解除收藏
            </h2>
            <p className="body-medium mt-2" style={{ color: 'var(--text-muted)' }}>
              解除收藏「{pendingUnbookmarkArticle.title}
              」後將移回「新聞暫存」，未來將隨前兩次開啟網頁的生命週期自動釋出。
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
