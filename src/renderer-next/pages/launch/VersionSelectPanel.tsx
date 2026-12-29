import { useState } from 'react';
import { t } from '../../../i18n';
import { Select } from '../../components/Select';
import { formatRelativeTime, loaderLabel, type VersionEntry } from '../../lib/versions';
import { useLaunch } from '../../state/launch';
import { useToast } from '../../state/toast';
import { useVersionInfo, useVersions } from '../../state/versions';

function VersionItem({
  entry,
  index,
  lastTime,
  showFolder,
  selected,
  onSelect,
}: {
  entry: VersionEntry;
  index: number;
  lastTime: number;
  showFolder: boolean;
  selected: boolean;
  onSelect(entry: VersionEntry): void;
}) {
  const info = useVersionInfo(entry);
  const timeText = formatRelativeTime(lastTime);

  const tags: string[] = [];
  if (info?.mcVersion && info.mcVersion !== entry.id) tags.push(`MC ${info.mcVersion}`);
  if (info) tags.push(loaderLabel(info));

  return (
    <div
      className={`version-item${selected ? ' selected' : ''}`}
      data-version-id={entry.id}
      data-version-root={entry.root}
      onClick={() => onSelect(entry)}
    >
      <span className="version-item-icon">
        <span className={`icon icon-${index === 0 && lastTime ? 'star' : 'box'}`} />
      </span>
      <span className="version-item-main">
        <span className="version-item-id">{entry.id}</span>
        <span className="version-item-sub">
          {tags.map((tag) => (
            <span key={tag} className="version-item-tag">
              {tag}
            </span>
          ))}
          {showFolder && <span className="version-item-tag version-item-folder">{entry.name}</span>}
          {timeText && <span className="version-item-time">{timeText}</span>}
        </span>
      </span>
      <span className="version-item-check icon icon-check" />
    </div>
  );
}

export function VersionSelectPanel() {
  const versions = useVersions();
  const launch = useLaunch();
  const { show: showToast } = useToast();
  const [importing, setImporting] = useState(false);

  const query = versions.search.trim();
  const countText = !versions.loaded
    ? t('ui.loading')
    : query
      ? t('ui.visible_total_versions', { visible: versions.visible.length, total: versions.total })
      : t('ui.count_versions', { count: versions.total });

  const rootCount = new Set(versions.entries.map((entry) => entry.root)).size;
  const showFolder = !versions.dirFilter && rootCount > 1;
  const selectedEntry = versions.selected
    ? versions.entries.find(
        (entry) => entry.id === versions.selected?.id && entry.root === versions.selected?.root,
      ) || null
    : null;

  const handleImport = async () => {
    if (importing) return;
    setImporting(true);
    try {
      launch.setStatus(t('ui.importing_version'));
      const result = await versions.importLocal();
      if (result?.cancelled) {
        launch.setStatus(t('ui.ready'));
        return;
      }
      if (result?.success) {
        launch.setStatus(t('ui.imported_name', { name: result.versionId }), 'success');
        showToast('ui.import_complete', t('ui.imported_name', { name: result.versionId }), 'success', 'local-install-done');
      } else {
        const error = result?.error || t('ui.unknown_error');
        launch.setStatus(t('ui.import_failed_error', { error }), 'error');
        showToast('ui.import_failed', error, 'error', 'local-install-failed');
      }
    } finally {
      setImporting(false);
    }
  };

  return (
    <div id="version-select-panel" className="version-select-panel">
      <div className="version-panel-header">
        <div className="version-panel-heading">
          <h3 className="version-panel-title">{t('ui.versions')}</h3>
          <div id="version-count" className="version-count">
            {countText}
          </div>
        </div>
        <button
          id="local-install-btn"
          className="version-import-btn"
          type="button"
          disabled={importing}
          onClick={() => void handleImport()}
        >
          <span className="icon icon-plus" />
          {t('ui.import')}
        </button>
      </div>

      <div className="version-search-row">
        <span className="icon icon-search" />
        <input
          id="launch-version-search"
          className="version-search-input"
          type="text"
          placeholder={t('ui.search_installed_versions')}
          autoComplete="off"
          spellCheck={false}
          value={versions.search}
          onChange={(event) => versions.setSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') versions.setSearch('');
          }}
        />
      </div>

      <div className="version-dir-row">
        <span className="version-dir-icon icon icon-box" />
        <Select
          className="version-dir-select"
          value={versions.dirFilter}
          options={versions.rootOptions}
          onChange={versions.setDirFilter}
          ariaLabel={t('ui.all_folders')}
        />
      </div>

      <div id="launch-version-list" className="version-list-container">
        {!versions.loaded ? (
          <div className="version-list-loading">{t('ui.scanning_local_versions')}</div>
        ) : versions.entries.length === 0 ? (
          <div className="version-list-empty">{t('ui.no_installed_versions')}</div>
        ) : versions.visible.length === 0 ? (
          <div className="version-list-empty">
            {t('ui.no_versions_match_query', { query: versions.search.trim() })}
          </div>
        ) : (
          versions.visible.map((entry, index) => {
            const lastTime =
              versions.history[entry.id]?.lastLaunch || versions.history[entry.id]?.downloadTime || 0;
            const selected = versions.selected?.id === entry.id && versions.selected?.root === entry.root;
            return (
              <VersionItem
                key={`${entry.root}|${entry.id}`}
                entry={entry}
                index={index}
                lastTime={lastTime}
                showFolder={showFolder}
                selected={selected}
                onSelect={versions.select}
              />
            );
          })
        )}
      </div>

      <div id="selected-version-info" className={`selected-version-info${selectedEntry ? '' : ' hidden'}`}>
        <div className="selected-version-label">{t('ui.selected')}</div>
        <div id="selected-version-name" className="selected-version-name">
          {selectedEntry ? `Minecraft ${selectedEntry.id}` : '-'}
        </div>
      </div>
    </div>
  );
}
