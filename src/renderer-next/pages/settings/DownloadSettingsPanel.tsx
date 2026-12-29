import { useEffect, useState, type KeyboardEvent } from 'react';
import { t } from '../../../i18n';
import type { CustomModSource, GameDirEntry } from '../../../types';
import { Select } from '../../components/Select';
import { useSettings } from '../../state/settings';
import { useToast } from '../../state/toast';

function parseJsonArray(raw: any): any[] {
  try {
    const value: any = JSON.parse(String(raw || '[]'));
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function parseDictionaries(raw: any): string[] {
  return parseJsonArray(raw).map((item: any) => String(item).trim()).filter(Boolean);
}

function parseCustomSources(raw: any): CustomModSource[] {
  return parseJsonArray(raw).filter((entry: any) => entry && entry.id && entry.baseUrl);
}

export function DownloadSettingsPanel() {
  const { settings, update, reload } = useSettings();
  const { show: showToast } = useToast();

  const [gameDirs, setGameDirs] = useState<GameDirEntry[]>([]);
  const [installDirLabel, setInstallDirLabel] = useState<string | null>(null);
  const [mirrorInput, setMirrorInput] = useState<string | null>(null);
  const [curseForgeKey, setCurseForgeKey] = useState<string | null>(null);
  const [threadValue, setThreadValue] = useState<string | null>(null);
  const [speedValue, setSpeedValue] = useState<number | null>(null);
  const [javaMirrorUrl, setJavaMirrorUrl] = useState<string | null>(null);
  const [dictInput, setDictInput] = useState('');
  const [dictionaries, setDictionaries] = useState<string[] | null>(null);
  const [sourceName, setSourceName] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceKind, setSourceKind] = useState('modrinth');
  const [customSources, setCustomSources] = useState<CustomModSource[] | null>(null);

  const download = settings?.download;
  const fileSource: string = download?.fileSource || 'auto';
  const versionSource: string = download?.versionSource || 'auto';
  const speedUnit: string = download?.speedUnit === 'mbs' ? 'mbs' : 'mbps';
  const modNameMapping: boolean = download?.modNameMapping !== false;
  const providers: string[] = String(download?.modNameProviders || 'mcmod,130wiki')
    .split(',')
    .map((item: string) => item.trim())
    .filter(Boolean);
  const storedDictionaries: string[] = dictionaries ?? parseDictionaries(download?.modNameDictionaries);
  const storedSources: CustomModSource[] = customSources ?? parseCustomSources(download?.modSources);
  const storedMirror: string = download?.customFileMirror || '';
  const storedKey: string = download?.curseForgeApiKey || '';
  const storedThreads: string = String(download?.maxConcurrent || 64);
  const storedSpeed: number = download?.speedLimit || 0;
  const storedMirrorChoice: string = download?.javaMirror || 'tsinghua';
  const javaMirror: string = storedMirrorChoice === 'nju' || storedMirrorChoice === 'custom' ? storedMirrorChoice : 'tsinghua';
  const storedJavaUrl: string = download?.customJavaMirror || '';
  const currentMirror: string = mirrorInput ?? storedMirror;
  const currentCurseForgeKey: string = curseForgeKey ?? storedKey;
  const currentThreads: string = threadValue ?? storedThreads;
  const currentSpeed: number = speedValue ?? storedSpeed;
  const currentJavaUrl: string = javaMirrorUrl ?? storedJavaUrl;
  const currentInstallLabel: string = installDirLabel ?? (download?.installDir || t('ui.default_folder_minecraft_in_the_launcher_data_folder'));

  const refreshGameDirs = async (): Promise<void> => {
    try {
      const data: any = await window.gpcl.getGameDirs();
      setGameDirs(Array.isArray(data?.dirs) ? data.dirs : []);
      if (data?.installDir) setInstallDirLabel(data.installDir);
    } catch {}
  };

  useEffect(() => {
    void refreshGameDirs();
  }, []);

  const saveSourceSelect = (field: 'fileSource' | 'versionSource', value: string): void => {
    void update((draft) => {
      draft.download[field] = value;
    });
  };

  const commitMirror = (): void => {
    if (mirrorInput === null) return;
    const value: string = mirrorInput.trim();
    if (value === storedMirror) return;
    void update((draft) => {
      draft.download.customFileMirror = value;
    });
    showToast(
      'ui.download_mirror_saved',
      value || t('ui.default_mirror_restored'),
      'success',
      'mirror-saved',
    );
  };

  const commitCurseForgeKey = (): void => {
    if (curseForgeKey === null) return;
    const value: string = curseForgeKey.trim();
    if (value === storedKey) return;
    void update((draft) => {
      draft.download.curseForgeApiKey = value;
    });
    showToast(
      'ui.curseforge_key_saved',
      value ? t('ui.the_official_api_will_be_preferred_for_searches') : t('ui.cleared'),
      'success',
      'cf-key-saved',
    );
  };

  const commitThreads = (): void => {
    if (threadValue === null) return;
    let value: number = parseInt(threadValue, 10);
    if (Number.isNaN(value) || value < 1) value = 1;
    if (value > 128) value = 128;
    setThreadValue(String(value));
    void update((draft) => {
      draft.download.maxConcurrent = value;
    });
  };

  const commitSpeed = (): void => {
    if (speedValue === null) return;
    const value: number = Math.min(20, Math.max(0, speedValue));
    setSpeedValue(value);
    void update((draft) => {
      draft.download.speedLimit = value;
    });
  };

  const toggleProvider = (key: string, checked: boolean): void => {
    const next: string[] = [];
    if (key === 'mcmod' ? checked : providers.includes('mcmod')) next.push('mcmod');
    if (key === '130wiki' ? checked : providers.includes('130wiki')) next.push('130wiki');
    void update((draft) => {
      draft.download.modNameProviders = next.join(',');
    });
  };

  const saveDictionaries = async (next: string[]): Promise<void> => {
    setDictionaries(next);
    await update((draft) => {
      draft.download.modNameDictionaries = JSON.stringify(next);
    });
  };

  const addDictionary = (): void => {
    const value: string = dictInput.trim();
    if (!value || storedDictionaries.includes(value)) return;
    setDictInput('');
    void saveDictionaries([...storedDictionaries, value]);
  };

  const removeDictionary = (entry: string): void => {
    void saveDictionaries(storedDictionaries.filter((item) => item !== entry));
  };

  const saveCustomSources = async (next: CustomModSource[]): Promise<void> => {
    setCustomSources(next);
    await update((draft) => {
      draft.download.modSources = JSON.stringify(next);
    });
    window.dispatchEvent(new CustomEvent('gpcl-mod-sources-changed'));
  };

  const addCustomSource = (): void => {
    const name: string = sourceName.trim();
    const baseUrl: string = sourceUrl.trim().replace(/\/+$/, '');
    if (!name || !/^https?:\/\//i.test(baseUrl)) {
      showToast('ui.invalid_source_url', t('ui.invalid_source_url'), 'error', 'mod-source-invalid');
      return;
    }
    const id: string = `custom-${Date.now().toString(36)}`;
    setSourceName('');
    setSourceUrl('');
    void saveCustomSources([...storedSources, { id, name, kind: sourceKind === 'curseforge' ? 'curseforge' : 'modrinth', baseUrl }]);
  };

  const removeCustomSource = (id: string): void => {
    void saveCustomSources(storedSources.filter((item) => item.id !== id));
  };

  const changeInstallDir = async (): Promise<void> => {
    const dir: string | null = await window.gpcl.selectDirectory();
    if (!dir) return;
    const confirmResult: any = await window.gpcl.showMessageDialog({
      type: 'warning',
      title: t('ui.switch_game_directory'),
      message: t('ui.switch_the_game_directory_to_dir', { dir }),
      detail: t('ui.new_versions_libraries_assets_and_mods_will_be_stored_here_existing_file_95fb56'),
      buttons: [t('ui.switch'), t('ui.cancel')],
      defaultId: 0,
      cancelId: 1,
    });
    if ((confirmResult?.response ?? 1) !== 0) return;
    await update((draft) => {
      draft.download.installDir = dir;
    });
    const added: any = await window.gpcl.addGameDir(dir);
    const target: string = String(added?.path || added?.installDir || dir);
    setInstallDirLabel(target);
    await refreshGameDirs();
    window.dispatchEvent(new CustomEvent('gpcl-game-dirs-changed'));
    await reload();
    showToast('ui.game_directory_switched', target, 'success', 'install-dir-changed');
  };

  const resetInstallDir = async (): Promise<void> => {
    await update((draft) => {
      draft.download.installDir = '';
    });
    setInstallDirLabel(t('ui.default_folder_minecraft_in_the_launcher_data_folder'));
    await refreshGameDirs();
    window.dispatchEvent(new CustomEvent('gpcl-game-dirs-changed'));
    await reload();
    showToast(
      'ui.default_directory_restored',
      t('ui.new_downloads_will_go_back_to_the_launcher_data_folder'),
      'info',
      'install-dir-reset',
    );
  };

  const addGameDir = async (): Promise<void> => {
    const dir: string | null = await window.gpcl.selectDirectory();
    if (!dir) return;
    const result: any = await window.gpcl.addGameDir(dir);
    await refreshGameDirs();
    window.dispatchEvent(new CustomEvent('gpcl-game-dirs-changed'));
    await reload();
    showToast('ui.folder_added', result?.path || dir, result?.success ? 'success' : 'error', 'game-dir-added');
  };

  const useDirForDownloads = async (dir: GameDirEntry): Promise<void> => {
    await update((draft) => {
      draft.download.installDir = dir.path;
    });
    setInstallDirLabel(dir.path);
    await refreshGameDirs();
    window.dispatchEvent(new CustomEvent('gpcl-game-dirs-changed'));
    await reload();
    showToast('ui.download_folder_changed', dir.path, 'success', 'game-dir-target');
  };

  const removeDir = async (dir: GameDirEntry): Promise<void> => {
    const result: any = await window.gpcl.removeGameDir(dir.path);
    if (!result?.success) return;
    await refreshGameDirs();
    window.dispatchEvent(new CustomEvent('gpcl-game-dirs-changed'));
    await reload();
    showToast('ui.folder_removed', dir.path, 'info', 'game-dir-removed');
  };

  const fileSourceOptions = [
    { value: 'auto', label: t('ui.official_first_mirror_when_slow') },
    { value: 'mirror-first', label: t('ui.prefer_mirrors') },
    { value: 'official-first', label: t('ui.prefer_official_sources') },
    { value: 'official-only', label: t('ui.prefer_official_sources_2') },
  ];
  const speedUnitOptions = [
    { value: 'mbps', label: t('ui.speed_unit_mbps') },
    { value: 'mbs', label: t('ui.speed_unit_mbs') },
  ];
  const sourceKindOptions = [
    { value: 'modrinth', label: t('ui.modrinth_compatible') },
    { value: 'curseforge', label: t('ui.curseforge_compatible') },
  ];
  const javaMirrorOptions = [
    { value: 'tsinghua', label: t('ui.tsinghua_mirror_recommended') },
    { value: 'nju', label: t('ui.nanjing_university_mirror') },
    { value: 'custom', label: t('ui.custom_mirror') },
  ];

  const inputKeyHandler = (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>): void => {
    if (event.key === 'Enter') event.currentTarget.blur();
  };

  return (
    <div id="settings-content-download" className="settings-content-panel active">
      <div className="settings-page-inner">
        <div className="settings-group">
          <h2 className="settings-group-title">{t('ui.download_settings')}</h2>
          <p className="settings-group-desc">{t('ui.sources_concurrency_and_speed')}</p>

          <div className="setting-card setting-card--group">
            <div className="setting-card-head">
              <span className="setting-card-icon"><span className="icon icon-download" /></span>
              <div>
                <div className="setting-card-title">{t('ui.download_source')}</div>
                <div className="setting-card-desc">{t('ui.priority_of_official_sources_and_the_bmclapi_mirror')}</div>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.file_download_source')}</div>
                <div className="setting-desc">{t('ui.client_assets_and_libraries')}</div>
              </div>
              <div className="setting-control">
                <Select
                  value={fileSource}
                  options={fileSourceOptions}
                  ariaLabel={t('ui.file_download_source')}
                  onChange={(value) => saveSourceSelect('fileSource', value)}
                />
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.version_list_source')}</div>
                <div className="setting-desc">{t('ui.version_manifest_version_json_and_asset_index')}</div>
              </div>
              <div className="setting-control">
                <Select
                  value={versionSource}
                  options={fileSourceOptions}
                  ariaLabel={t('ui.version_list_source')}
                  onChange={(value) => saveSourceSelect('versionSource', value)}
                />
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.custom_file_mirror')}</div>
                <div className="setting-desc">{t('ui.mirror_root_url_e_g_https_bmclapi2_bangbang93_com_leave_empty_for_bmclapi')}</div>
              </div>
              <div className="setting-control setting-control-column">
                <input
                  type="text"
                  id="settings-custom-file-mirror"
                  className="setting-input"
                  placeholder="https://bmclapi2.bangbang93.com"
                  value={currentMirror}
                  onChange={(event) => setMirrorInput(event.target.value)}
                  onBlur={commitMirror}
                  onKeyDown={inputKeyHandler}
                />
              </div>
            </div>
          </div>

          <div className="setting-card setting-card--group">
            <div className="setting-card-head">
              <span className="setting-card-icon"><span className="icon icon-save" /></span>
              <div>
                <div className="setting-card-title">{t('ui.game_directories')}</div>
                <div className="setting-card-desc">{t('ui.game_directory_card_desc')}</div>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.download_folder')}</div>
                <div className="setting-desc" id="settings-install-dir-label">{currentInstallLabel}</div>
              </div>
              <div className="setting-control setting-control-column">
                <div className="install-dir-actions">
                  <button
                    id="settings-install-dir-change"
                    className="settings-action-btn"
                    type="button"
                    onClick={() => void changeInstallDir()}
                  >
                    {t('ui.change_folder')}
                  </button>
                  <button
                    id="settings-install-dir-reset"
                    className="settings-action-btn settings-action-btn-secondary"
                    type="button"
                    onClick={() => void resetInstallDir()}
                  >
                    {t('ui.reset')}
                  </button>
                </div>
              </div>
            </div>

            <div className="setting-row setting-row--stack">
              <div className="setting-left">
                <div className="setting-label">{t('ui.game_directories')}</div>
                <div className="setting-desc">{t('ui.game_directories_desc')}</div>
              </div>
              <div className="setting-control setting-control-column">
                <div id="settings-game-dir-list" className="settings-dir-list">
                  {gameDirs.map((dir) => (
                    <div className="settings-dir-row" key={dir.path}>
                      <div className="settings-dir-main">
                        <div className="settings-dir-name">{dir.name || dir.path}</div>
                        <div className="settings-dir-path" title={dir.path}>{dir.path}</div>
                      </div>
                      <div className="settings-dir-badges">
                        {dir.isInstall && <span className="settings-dir-badge">{t('ui.current_download_folder')}</span>}
                        {dir.isDefault && <span className="settings-dir-badge muted">{t('ui.default_folder')}</span>}
                      </div>
                      <div className="settings-dir-actions">
                        {!dir.isInstall && (
                          <button
                            type="button"
                            className="settings-action-btn settings-action-btn-secondary"
                            onClick={() => void useDirForDownloads(dir)}
                          >
                            {t('ui.use_for_downloads')}
                          </button>
                        )}
                        <button
                          type="button"
                          className="settings-action-btn settings-action-btn-secondary"
                          onClick={() => void window.gpcl.openFolder(dir.path)}
                        >
                          {t('ui.open')}
                        </button>
                        {!dir.isDefault && (
                          <button
                            type="button"
                            className="settings-action-btn settings-action-btn-secondary"
                            onClick={() => void removeDir(dir)}
                          >
                            {t('ui.remove')}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <button
                  id="settings-add-game-dir"
                  className="settings-action-btn"
                  type="button"
                  onClick={() => void addGameDir()}
                >
                  {t('ui.add_folder')}
                </button>
              </div>
            </div>
          </div>

          <div className="setting-card setting-card--group">
            <div className="setting-card-head">
              <span className="setting-card-icon"><span className="icon icon-search" /></span>
              <div>
                <div className="setting-card-title">{t('ui.mod_name_mapping')}</div>
                <div className="setting-card-desc">{t('ui.mod_name_mapping_desc')}</div>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.enable_mod_name_mapping')}</div>
                <div className="setting-desc">{t('ui.enable_mod_name_mapping_desc')}</div>
              </div>
              <div className="setting-control">
                <label className="switch">
                  <input
                    type="checkbox"
                    id="settings-mod-name-mapping"
                    checked={modNameMapping}
                    onChange={(event) => {
                      const checked: boolean = event.target.checked;
                      void update((draft) => {
                        draft.download.modNameMapping = checked;
                      });
                    }}
                  />
                  <span className="slider" />
                </label>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.mapping_sources')}</div>
                <div className="setting-desc">{t('ui.mapping_sources_desc')}</div>
              </div>
              <div className="setting-control setting-control-column">
                <div className="settings-check-list">
                  <label className="settings-check">
                    <input
                      type="checkbox"
                      id="settings-map-mcmod"
                      value="mcmod"
                      checked={providers.includes('mcmod')}
                      onChange={(event) => toggleProvider('mcmod', event.target.checked)}
                    />
                    {' '}
                    <span>MC 百科</span>
                  </label>
                  <label className="settings-check">
                    <input
                      type="checkbox"
                      id="settings-map-130wiki"
                      value="130wiki"
                      checked={providers.includes('130wiki')}
                      onChange={(event) => toggleProvider('130wiki', event.target.checked)}
                    />
                    {' '}
                    <span>轻之舟百科</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.custom_dictionaries')}</div>
                <div className="setting-desc">{t('ui.custom_dictionaries_desc')}</div>
              </div>
              <div className="setting-control setting-control-column setting-control--form">
                <div className="settings-inline-add">
                  <input
                    type="text"
                    id="settings-map-dict-input"
                    className="setting-input"
                    placeholder="https://.../mods.json"
                    value={dictInput}
                    onChange={(event) => setDictInput(event.target.value)}
                    onKeyDown={inputKeyHandler}
                  />
                  <button
                    id="settings-map-dict-add"
                    className="settings-action-btn"
                    type="button"
                    onClick={addDictionary}
                  >
                    {t('ui.add')}
                  </button>
                </div>
                <div id="settings-map-dict-list" className="settings-tag-list">
                  {storedDictionaries.map((entry) => (
                    <div className="settings-tag" key={entry}>
                      <span title={entry}>{entry}</span>
                      <button
                        type="button"
                        className="settings-tag-remove"
                        title={t('ui.remove')}
                        onClick={() => removeDictionary(entry)}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="setting-card setting-card--group">
            <div className="setting-card-head">
              <span className="setting-card-icon"><span className="icon icon-box" /></span>
              <div>
                <div className="setting-card-title">{t('ui.mod_source')}</div>
                <div className="setting-card-desc">{t('ui.the_official_curseforge_api_needs_an_api_key_the_public_mirror_is_used_w_bc3de1')}</div>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">CurseForge API Key</div>
                <div className="setting-desc">{t('ui.optional_without_a_key_only_the_public_mirror_is_used_curseforge_search_6223ec')}</div>
              </div>
              <div className="setting-control setting-control-column">
                <input
                  type="text"
                  id="settings-curseforge-key"
                  className="setting-input"
                  placeholder={t('ui.leave_empty_to_use_modrinth_and_the_mirror_only')}
                  value={currentCurseForgeKey}
                  onChange={(event) => setCurseForgeKey(event.target.value)}
                  onBlur={commitCurseForgeKey}
                  onKeyDown={inputKeyHandler}
                />
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.custom_mod_sources')}</div>
                <div className="setting-desc">{t('ui.custom_mod_sources_desc')}</div>
              </div>
              <div className="setting-control setting-control-column setting-control--form">
                <div className="settings-source-form">
                  <input
                    type="text"
                    id="settings-mod-source-name"
                    className="setting-input"
                    placeholder={t('ui.source_name')}
                    value={sourceName}
                    onChange={(event) => setSourceName(event.target.value)}
                  />
                  <Select
                    value={sourceKind}
                    options={sourceKindOptions}
                    ariaLabel={t('ui.mod_source')}
                    className="settings-source-kind"
                    onChange={setSourceKind}
                  />
                  <input
                    type="text"
                    id="settings-mod-source-url"
                    className="setting-input"
                    placeholder={t('ui.source_base_url')}
                    value={sourceUrl}
                    onChange={(event) => setSourceUrl(event.target.value)}
                  />
                  <button
                    id="settings-mod-source-add"
                    className="settings-action-btn"
                    type="button"
                    onClick={addCustomSource}
                  >
                    {t('ui.add_source')}
                  </button>
                </div>
                <div id="settings-mod-source-list" className="settings-tag-list">
                  {storedSources.map((source) => {
                    const label: string = `${source.name} · ${source.kind === 'curseforge' ? t('ui.curseforge_compatible') : t('ui.modrinth_compatible')} · ${source.baseUrl}`;
                    return (
                      <div className="settings-tag" key={source.id}>
                        <span title={label}>{label}</span>
                        <button
                          type="button"
                          className="settings-tag-remove"
                          title={t('ui.remove')}
                          onClick={() => removeCustomSource(source.id)}
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="setting-card setting-card--group">
            <div className="setting-card-head">
              <span className="setting-card-icon"><span className="icon icon-thread" /></span>
              <div>
                <div className="setting-card-title">{t('ui.speed')}</div>
                <div className="setting-card-desc">{t('ui.concurrent_connections_and_overall_speed_limit')}</div>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.maximum_threads')}</div>
                <div className="setting-desc">{t('ui.more_threads_help_with_many_small_files_64_128_is_recommended')}</div>
              </div>
              <div className="setting-control setting-control-slider">
                <input
                  type="range"
                  id="num-threads"
                  className="range-input"
                  min={1}
                  max={128}
                  step={1}
                  value={currentThreads}
                  onChange={(event) => setThreadValue(event.target.value)}
                  onMouseUp={commitThreads}
                  onTouchEnd={commitThreads}
                  onKeyUp={commitThreads}
                  onBlur={commitThreads}
                />
                <span className="range-value" id="num-threads-value">{currentThreads}</span>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.speed_limit')}</div>
                <div className="setting-desc">{t('ui.shared_by_all_downloads_0_means_unlimited_takes_effect_on_the_next_download')}</div>
              </div>
              <div className="setting-control setting-control-slider">
                <input
                  type="range"
                  id="settings-speed-limit"
                  className="range-input"
                  min={0}
                  max={20}
                  step={1}
                  value={currentSpeed}
                  onChange={(event) => setSpeedValue(parseInt(event.target.value, 10) || 0)}
                  onMouseUp={commitSpeed}
                  onTouchEnd={commitSpeed}
                  onKeyUp={commitSpeed}
                  onBlur={commitSpeed}
                />
                <span className="range-value" id="settings-speed-limit-value">
                  {currentSpeed > 0 ? `${currentSpeed} MB/s` : t('ui.unlimited')}
                </span>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.speed_unit')}</div>
                <div className="setting-desc">{t('ui.speed_unit_desc')}</div>
              </div>
              <div className="setting-control">
                <Select
                  value={speedUnit}
                  options={speedUnitOptions}
                  ariaLabel={t('ui.speed_unit')}
                  onChange={(value) => {
                    const next: string = value === 'mbs' ? 'mbs' : 'mbps';
                    void (async () => {
                      await update((draft) => {
                        draft.download.speedUnit = next;
                      });
                      window.dispatchEvent(new CustomEvent('gpcl-speed-unit-changed', { detail: next }));
                    })();
                  }}
                />
              </div>
            </div>
          </div>

          <div className="setting-card setting-card--group">
            <div className="setting-card-head">
              <span className="setting-card-icon"><span className="icon icon-save" /></span>
              <div>
                <div className="setting-card-title">{t('ui.java_downloads')}</div>
                <div className="setting-card-desc">{t('ui.java_uses_the_mirror_below_independently')}</div>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.java_mirror')}</div>
                <div className="setting-desc">{t('ui.preferred_download_mirror_falls_back_to_other_mirrors_and_official_sourc_de74aa')}</div>
              </div>
              <div className="setting-control">
                <Select
                  value={javaMirror}
                  options={javaMirrorOptions}
                  ariaLabel={t('ui.java_mirror')}
                  onChange={(value) => {
                    const url: string = currentJavaUrl;
                    void update((draft) => {
                      draft.download.javaMirror = value;
                      draft.download.customJavaMirror = url;
                    });
                  }}
                />
              </div>
            </div>

            <div id="custom-java-mirror-container" className={`setting-row${javaMirror === 'custom' ? '' : ' hidden'}`}>
              <div className="setting-left">
                <div className="setting-label">{t('ui.custom_mirror_url')}</div>
                <div className="setting-desc">{t('ui.use_the_v_variable_to_insert_the_java_version')}</div>
              </div>
              <div className="setting-control setting-control-column">
                <input
                  type="text"
                  id="custom-java-mirror-url"
                  className="setting-input"
                  placeholder="https://example.com/java/{v}/OpenJDK{v}U-jre_x64_windows_hotspot_{v}.zip"
                  value={currentJavaUrl}
                  onChange={(event) => {
                    const value: string = event.target.value;
                    setJavaMirrorUrl(value);
                    void update((draft) => {
                      draft.download.javaMirror = javaMirror;
                      draft.download.customJavaMirror = value;
                    });
                  }}
                />
                <div className="setting-desc mirror-help">
                  <strong>{t('ui.supported_variables')}</strong>
                  <ul>
                    <li>
                      <code>{'{v}'}</code>
                      {' '}
                      {t('ui.java_version_number_e_g_8_17_21_25')}
                    </li>
                    <li>
                      <code>{'{version}'}</code>
                      {' '}
                      {t('ui.full_version_string_e_g_17_0_20_1_1_changes_with_upstream_releases')}
                    </li>
                  </ul>
                  <strong>{t('ui.example')}</strong>
                  <div className="mirror-help-code">
                    <div className="mirror-help-label">{t('ui.tsinghua')}</div>
                    <div className="mirror-help-url">https://mirrors.tuna.tsinghua.edu.cn/Adoptium/{'{v}'}/jre/x64/windows/</div>
                    <div className="mirror-help-label">{t('ui.custom_2')}</div>
                    <div className="mirror-help-url">https://cdn.example.com/java/{'{v}'}/OpenJDK{'{v}'}U-jre_x64_windows_hotspot_{'{v}'}.zip</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
