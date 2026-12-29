import { useEffect, useRef, useState } from 'react';
import { t } from '../../i18n';
import { GameMonitor } from '../components/GameMonitor';
import { HomeStats } from '../components/HomeStats';
import type { VersionEntry } from '../lib/versions';
import { useLaunch } from '../state/launch';
import { useToast } from '../state/toast';
import { useVersions } from '../state/versions';
import type { PageId } from '../App';
import { AuthPanel } from './launch/AuthPanel';
import { VersionSelectPanel } from './launch/VersionSelectPanel';
import { VersionSettingsPanel } from './launch/VersionSettingsPanel';

const STATUS_COLORS: Record<string, string> = {
  error: '#ef5350',
  success: '#66bb6a',
  info: '#e0e0e0',
};

type LaunchPanel = 'select' | 'settings' | null;

export function LaunchPage({ onNavigate }: { onNavigate(page: PageId): void }) {
  const versions = useVersions();
  const launch = useLaunch();
  const { show: showToast } = useToast();
  const [panel, setPanel] = useState<LaunchPanel>(null);
  const [settingsEntry, setSettingsEntry] = useState<VersionEntry | null>(null);
  const [returnToSelect, setReturnToSelect] = useState(false);
  const initialized = useRef(false);

  const selected = versions.selected;
  const selectedEntry = selected
    ? versions.entries.find((entry) => entry.id === selected.id && entry.root === selected.root) || null
    : null;
  const noGames = versions.loaded && versions.entries.length === 0;

  useEffect(() => {
    if (initialized.current || !versions.loaded) return;
    initialized.current = true;
    if (versions.entries.length > 0) {
      launch.setStatus(t('ui.count_installed_versions_found', { count: versions.entries.length }));
    } else {
      launch.setStatus(t('ui.no_installed_versions'));
    }
  }, [launch, versions.loaded, versions.entries.length]);

  return (
    <>
      <div id="launch-panel" className="launch-panel">
        <div className="launch-sidebar">
          <AuthPanel />

          <button
            id="launch-btn"
            type="button"
            className={`launch-button${noGames ? ' no-game' : ''}`}
            data-mode={noGames ? 'download' : 'launch'}
            disabled={launch.launching || !versions.loaded}
            onClick={() => {
              if (noGames) onNavigate('download');
              else void launch.launchGame();
            }}
          >
            <span className="launch-text">
              <span className={`icon icon-${noGames ? 'download' : 'play'}`} />
              {noGames ? t('ui.go_to_download') : t('ui.launch_game')}
            </span>
          </button>

          {selectedEntry && (
            <div id="selected-version-display" className="selected-version-display">
              <span className="version-display-label">{t('ui.launching')}</span>
              <span id="selected-version-text" className="version-display-text">
                {selectedEntry.id}
              </span>
            </div>
          )}

          <div className="launch-footer">
            <button
              id="version-settings"
              className="footer-btn"
              type="button"
              onClick={() => {
                if (!selectedEntry) {
                  showToast('ui.no_version_selected', '', 'warning');
                  return;
                }
                setReturnToSelect(panel === 'select');
                setSettingsEntry(selectedEntry);
                setPanel('settings');
              }}
            >
              <span className="footer-text">{t('ui.version_settings')}</span>
            </button>
            <button
              id="version-select"
              className="footer-btn"
              type="button"
              onClick={() => {
                if (panel === 'settings') return;
                setPanel(panel === 'select' ? null : 'select');
              }}
            >
              <span className="footer-text">{t('ui.select_version')}</span>
            </button>
          </div>

          <HomeStats />
        </div>

        <div className="launch-content">
          {panel === 'settings' && settingsEntry ? (
            <VersionSettingsPanel
              entry={settingsEntry}
              onClose={(showVersionList) => {
                setSettingsEntry(null);
                setPanel(showVersionList || returnToSelect ? 'select' : null);
                setReturnToSelect(false);
              }}
            />
          ) : panel === 'select' ? (
            <VersionSelectPanel />
          ) : null}

          {panel !== 'settings' && (
            <div
              id="status"
              className="status"
              style={{ color: STATUS_COLORS[launch.status.kind] || STATUS_COLORS.info }}
            >
              {launch.status.text}
            </div>
          )}
        </div>

        <GameMonitor />
      </div>
    </>
  );
}
