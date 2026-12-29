import { useEffect, useState } from 'react';
import { t } from '../i18n';
import { CrashDialog } from './components/CrashDialog';
import { DownloadDock } from './components/DownloadDock';
import { LaunchOverlay } from './components/LaunchOverlay';
import { StatsOverlay } from './components/StatsOverlay';
import { UpdateWidget } from './components/UpdateWidget';
import { WelcomeOverlay } from './components/WelcomeOverlay';
import { UpgradeNotice } from './components/UpgradeNotice';
import { LaunchPage } from './pages/LaunchPage';
import { DownloadPage } from './pages/DownloadPage';
import { SettingsPage } from './pages/SettingsPage';
import { AuthProvider } from './state/auth';
import { DialogProvider } from './state/dialog';
import { DownloadProvider } from './state/download';
import { GameProvider } from './state/game';
import { LaunchProvider } from './state/launch';
import { NamePromptProvider } from './state/namePrompt';
import { PlayerProvider } from './state/player';
import { SettingsProvider } from './state/settings';
import { useLocaleRevision } from './state/locale';
import { ModInstallProvider } from './state/modInstall';
import { ModManagerProvider } from './state/modManager';
import { StatsProvider, useStats } from './state/stats';
import { ToastProvider } from './state/toast';
import { UpdateProvider, useUpdate } from './state/update';
import { VersionsProvider } from './state/versions';

export type PageId = 'launch' | 'download' | 'settings';

const NAV: Array<{ id: PageId; icon: string; label: string }> = [
  { id: 'launch', icon: 'play', label: 'ui.launch' },
  { id: 'download', icon: 'download', label: 'ui.download' },
  { id: 'settings', icon: 'gear', label: 'ui.settings' },
];

interface RestoreState {
  page?: string;
  tab?: string;
}

function readRestore(): RestoreState | null {
  try {
    return JSON.parse(sessionStorage.getItem('gpcl:restore') || 'null');
  } catch {
    return null;
  }
}

function Shell({ onReady }: { onReady: () => void }) {
  const [restore] = useState<RestoreState | null>(readRestore);
  const [page, setPage] = useState<PageId>(() => {
    if (restore?.page === 'settings') return 'settings';
    if (restore?.page === 'download') return 'download';
    return 'launch';
  });
  const update = useUpdate();
  const stats = useStats();

  useEffect(() => {
    onReady();
    try {
      sessionStorage.removeItem('gpcl:restore');
    } catch {}
  }, [onReady]);

  return (
    <div className="app-layout">
      <div className="titlebar">
        <div className="titlebar-left">
          <div className="title">GPCL</div>
        </div>
        <div className="titlebar-center">
          <nav className="menu-bar">
            <ul className="menu">
              {NAV.map((item) => (
                <li
                  key={item.id}
                  id={`menu-${item.id}`}
                  className={`menu-item${page === item.id ? ' active' : ''}`}
                  style={item.id === 'settings' && update.showBadges ? { position: 'relative' } : undefined}
                  onClick={() => {
                    stats.closeOverlay();
                    setPage(item.id);
                  }}
                >
                  <span className={`menu-icon icon icon-${item.icon}`} />
                  {t(item.label)}
                  {item.id === 'settings' && update.showBadges && (
                    <span
                      className="update-badge"
                      style={{
                        position: 'absolute',
                        top: 2,
                        right: 2,
                        width: 8,
                        height: 8,
                        background: '#f44336',
                        borderRadius: '50%',
                      }}
                    />
                  )}
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="window-controls">
          <button
            id="minimize-btn"
            className="min-btn"
            type="button"
            aria-label={t('ui.minimize')}
            onClick={() => void window.gpcl.minimizeWindow()}
          >
            <span className="icon icon-minimize" />
          </button>
          <button
            id="close-btn"
            className="close-btn"
            type="button"
            aria-label={t('ui.close')}
            onClick={() => void window.gpcl.closeWindow()}
          >
            <span className="icon icon-close" />
          </button>
        </div>
      </div>

      <UpdateWidget onNavigate={setPage} />

      <main className="main-content">
        <div className="container">
          <div className="header" />
          {page === 'launch' && <LaunchPage onNavigate={setPage} />}
          {page === 'download' && <DownloadPage />}
          {page === 'settings' && <SettingsPage initialTab={restore?.tab} onNavigate={setPage} />}
        </div>
      </main>
    </div>
  );
}

export function App({ onReady }: { onReady: () => void }) {
  useLocaleRevision();
  return (
    <ToastProvider>
      <DialogProvider>
        <ModManagerProvider>
          <NamePromptProvider>
            <SettingsProvider>
              <AuthProvider>
                <PlayerProvider>
                  <VersionsProvider>
                    <ModInstallProvider>
                      <GameProvider>
                      <LaunchProvider>
                        <DownloadProvider>
                          <UpdateProvider>
                            <StatsProvider>
                              <Shell onReady={onReady} />
                              <LaunchOverlay />
                              <DownloadDock />
                              <CrashDialog />
                              <StatsOverlay />
                              <WelcomeOverlay />
                              <UpgradeNotice />
                            </StatsProvider>
                          </UpdateProvider>
                        </DownloadProvider>
                      </LaunchProvider>
                      </GameProvider>
                    </ModInstallProvider>
                  </VersionsProvider>
                </PlayerProvider>
              </AuthProvider>
            </SettingsProvider>
          </NamePromptProvider>
        </ModManagerProvider>
      </DialogProvider>
    </ToastProvider>
  );
}
