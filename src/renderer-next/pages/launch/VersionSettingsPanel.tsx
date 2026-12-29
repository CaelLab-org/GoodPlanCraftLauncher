import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../../i18n';
import { Select, type SelectOption } from '../../components/Select';
import type { VersionEntry } from '../../lib/versions';
import { useDialog } from '../../state/dialog';
import { useModManager } from '../../state/modManager';
import { useToast } from '../../state/toast';
import { useVersions } from '../../state/versions';

interface VersionSettingsState {
  memory: string;
  windowMode: string;
  startupMode: string;
  serverIp: string;
  isolation: boolean;
  javaVersion: string;
}

const MEMORY_OPTIONS = ['0.5', '1', '2', '4', '6', '8', '16'];

export function VersionSettingsPanel({
  entry,
  onClose,
}: {
  entry: VersionEntry;
  onClose(showVersionList?: boolean): void;
}) {
  const versions = useVersions();
  const { confirm } = useDialog();
  const modManager = useModManager();
  const { show: showToast } = useToast();

  const [loaded, setLoaded] = useState(false);
  const [info, setInfo] = useState<any>(null);
  const [settings, setSettings] = useState<VersionSettingsState | null>(null);
  const [javaOptions, setJavaOptions] = useState<SelectOption[]>([]);
  const [verifying, setVerifying] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteChecked, setDeleteChecked] = useState(false);

  const saveTimer = useRef<number | null>(null);
  const serverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [infoResult, settingsResult, runtimes] = await Promise.all([
        window.gpcl.getVersionInfo(entry.id, entry.root).catch(() => null),
        window.gpcl.getVersionSettings(entry.id, entry.root).catch(() => null),
        window.gpcl.listJavaRuntimes().catch(() => []),
      ]);
      if (!active) return;

      const nextInfo = infoResult?.success ? infoResult.info : null;
      const stored = settingsResult?.success && settingsResult.settings ? settingsResult.settings : {};
      const runtimeList: any[] = Array.isArray(runtimes) ? runtimes : [];

      const options: SelectOption[] = [
        { value: 'auto', label: t('ui.java_auto') },
        ...runtimeList.map((runtime: any) => ({
          value: String(runtime.major),
          label: runtime.custom
            ? t('ui.java_custom_option')
            : t('ui.java_version_option', { version: runtime.major }),
        })),
      ];
      const savedJava = String(stored.javaVersion || (stored.javaPath ? 'custom' : 'auto'));
      if (stored.javaPath && savedJava === 'auto') {
        options.push({ value: 'custom', label: t('ui.java_custom_option') });
      }

      setInfo(nextInfo);
      setJavaOptions(options);
      setSettings({
        memory: stored.memory || 'global',
        windowMode: stored.windowMode || 'global',
        startupMode: stored.startupMode || 'default',
        serverIp: stored.serverIp || '',
        isolation: typeof stored.isolation === 'boolean' ? stored.isolation : nextInfo?.isolated !== false,
        javaVersion: options.some((option) => option.value === savedJava) ? savedJava : 'auto',
      });
      setLoaded(true);
    })();
    return () => {
      active = false;
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, [entry.id, entry.root]);

  useEffect(() => {
    if (settings?.startupMode === 'join') {
      serverRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [settings?.startupMode]);

  const saveNow = useCallback(
    async (next: VersionSettingsState): Promise<boolean> => {
      try {
        const result: any = await window.gpcl.saveVersionSettings(entry.id, next, entry.root);
        if (result?.success) return true;
        showToast('ui.save_failed', result?.error || t('ui.could_not_save_version_settings'), 'error');
      } catch (error: any) {
        showToast('ui.save_failed', error?.message || '', 'error');
      }
      return false;
    },
    [entry.id, entry.root, showToast],
  );

  const update = (patch: Partial<VersionSettingsState>, immediate = true) => {
    if (!settings) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    if (immediate) {
      void saveNow(next);
    } else {
      saveTimer.current = window.setTimeout(() => {
        void saveNow(next);
      }, 300);
    }
  };

  const refreshInfo = async () => {
    try {
      const result: any = await window.gpcl.getVersionInfo(entry.id, entry.root);
      if (result?.success) setInfo(result.info);
    } catch {}
  };

  const openFolder = (kind: 'version' | 'mods' | 'shaders') => {
    const target =
      kind === 'version' ? info?.versionDir : kind === 'mods' ? info?.modsDir : info?.shaderpacksDir;
    if (target) void window.gpcl.openFolder(target);
  };

  const verifyFiles = async () => {
    if (verifying) return;
    setVerifying(true);
    try {
      const result: any = await window.gpcl.repairVersionFiles(entry.id, entry.root);
      if (result?.success) {
        const message =
          result.repaired > 0
            ? t('ui.repaired_files_count', { count: result.repaired })
            : t('ui.game_files_are_intact');
        showToast('ui.verify_game_files', message, 'success', 'verify-game-files');
      } else {
        showToast('ui.verify_game_files', result?.error || t('ui.failed'), 'error', 'verify-game-files');
      }
    } catch (error: any) {
      showToast('ui.verify_game_files', error?.message || t('ui.failed'), 'error', 'verify-game-files');
    } finally {
      setVerifying(false);
    }
  };

  const handleDeleteToggle = async (checked: boolean) => {
    if (!checked) {
      setDeleteChecked(false);
      return;
    }
    setDeleteChecked(true);
    const ok = await confirm({
      title: t('ui.delete_version'),
      message: t('ui.delete_version_name_this_cannot_be_undone', { name: entry.id }),
      confirmText: t('ui.delete_version'),
      cancelText: t('ui.cancel'),
      danger: true,
    });
    if (!ok) {
      setDeleteChecked(false);
      return;
    }

    setDeleting(true);
    try {
      const result: any = await window.gpcl.deleteVersion(entry.id, entry.root);
      if (result?.success) {
        showToast('ui.deleted', t('ui.version_name_deleted', { name: entry.id }), 'success');
        if (versions.selected?.id === entry.id && versions.selected?.root === entry.root) {
          versions.select(null);
        }
        await versions.refresh(false);
        onClose(true);
      } else {
        setDeleteChecked(false);
        showToast('ui.delete_failed', result?.error || t('ui.could_not_delete_the_version'), 'error');
      }
    } catch (error: any) {
      setDeleteChecked(false);
      showToast('ui.delete_failed', error?.message || '', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleBack = async () => {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    if (settings) await saveNow(settings);
    onClose(false);
  };

  const memoryOptions = useMemo<SelectOption[]>(
    () => [
      { value: 'global', label: t('ui.use_global_setting') },
      ...MEMORY_OPTIONS.map((value) => ({
        value,
        label: value === '0.5' ? '512 MB' : `${value} GB`,
      })),
    ],
    [],
  );

  return (
    <div id="version-settings-panel" className="version-settings-panel">
      <div className="version-settings-header">
        <button
          className="version-settings-back"
          id="version-settings-back-btn"
          type="button"
          onClick={() => void handleBack()}
        >
          <span className="icon icon-arrow-left" />
        </button>
        <h3 className="version-settings-title" id="version-settings-title">
          {t('ui.version_settings_version', { version: entry.id })}
        </h3>
      </div>

      <div className="version-settings-body">
        {!loaded || !settings ? (
          <div className="version-list-loading">{t('ui.loading_2')}</div>
        ) : (
          <>
            <div className="version-settings-section">
              <h4 className="section-title">{t('ui.version_actions')}</h4>

              <div className="setting-item">
                <div className="setting-info">
                  <div className="setting-label">{t('ui.version_folder')}</div>
                  <div className="setting-desc">{t('ui.open_this_version_s_folder')}</div>
                </div>
                <button
                  className="setting-btn"
                  id="version-open-folder-btn"
                  type="button"
                  onClick={() => openFolder('version')}
                >
                  {t('ui.open')}
                </button>
              </div>

              <div className="setting-item">
                <div className="setting-info">
                  <div className="setting-label">{t('ui.verify_game_files')}</div>
                  <div className="setting-desc">{t('ui.verify_game_files_desc')}</div>
                </div>
                <button
                  className="setting-btn"
                  id="version-verify-files-btn"
                  type="button"
                  disabled={verifying}
                  onClick={() => void verifyFiles()}
                >
                  {verifying ? t('ui.checking_game_files') : t('ui.verify_and_repair')}
                </button>
              </div>

              <div className={`setting-item${info?.hasModLoader ? '' : ' hidden'}`} id="version-mod-folder-item">
                <div className="setting-info">
                  <div className="setting-label">{t('ui.mods_folder')}</div>
                  <div className="setting-desc">{t('ui.open_the_mods_folder_this_version_actually_uses')}</div>
                </div>
                <button
                  className="setting-btn"
                  id="version-open-mods-btn"
                  type="button"
                  onClick={() => openFolder('mods')}
                >
                  {t('ui.open')}
                </button>
              </div>

              <div
                className={`setting-item${info?.hasModLoader ? '' : ' hidden'}`}
                id="version-manage-mods-item"
              >
                <div className="setting-info">
                  <div className="setting-label">{t('ui.mods')}</div>
                  <div className="setting-desc">{t('ui.manage_installed_mods_desc')}</div>
                </div>
                <button
                  className="setting-btn"
                  id="version-manage-mods-btn"
                  type="button"
                  onClick={() => modManager.open(entry.id, entry.root)}
                >
                  {t('ui.manage')}
                </button>
              </div>

              <div
                className={`setting-item${info?.hasOptiFine ? '' : ' hidden'}`}
                id="version-shader-folder-item"
              >
                <div className="setting-info">
                  <div className="setting-label">{t('ui.shader_packs_folder')}</div>
                  <div className="setting-desc">
                    {t('ui.open_the_shaderpacks_folder_this_version_actually_uses')}
                  </div>
                </div>
                <button
                  className="setting-btn"
                  id="version-open-shaders-btn"
                  type="button"
                  onClick={() => openFolder('shaders')}
                >
                  {t('ui.open')}
                </button>
              </div>

              <div className="setting-item">
                <div className="setting-info">
                  <div className="setting-label">{t('ui.delete_version')}</div>
                  <div className="setting-desc">{t('ui.delete_all_files_for_this_version')}</div>
                </div>
                <label className="toggle-switch">
                  <input
                    type="checkbox"
                    id="version-delete-enable"
                    checked={deleteChecked}
                    disabled={deleting}
                    onChange={(event) => void handleDeleteToggle(event.target.checked)}
                  />
                  <span className="slider" />
                </label>
              </div>
            </div>

            <div className="version-settings-section">
              <h4 className="section-title">{t('ui.game_settings')}</h4>
              <p className="section-desc">{t('ui.use_global_setting_follows_the_value_in_settings')}</p>

              <div className="setting-item">
                <div className="setting-info">
                  <div className="setting-label">{t('ui.version_isolation')}</div>
                  <div className="setting-desc">{t('ui.version_isolation_desc')}</div>
                </div>
                <Select
                  value={settings.isolation ? 'on' : 'off'}
                  options={[
                    { value: 'on', label: t('ui.isolation_enabled') },
                    { value: 'off', label: t('ui.isolation_disabled') },
                  ]}
                  onChange={(value) => {
                    void (async () => {
                      const next = { ...settings, isolation: value !== 'off' };
                      setSettings(next);
                      if (await saveNow(next)) await refreshInfo();
                    })();
                  }}
                  ariaLabel={t('ui.version_isolation')}
                />
              </div>

              <div className="setting-item">
                <div className="setting-info">
                  <div className="setting-label">{t('ui.java_version')}</div>
                  <div className="setting-desc">{t('ui.java_version_desc')}</div>
                </div>
                <Select
                  value={settings.javaVersion}
                  options={javaOptions}
                  onChange={(value) => update({ javaVersion: value })}
                  ariaLabel={t('ui.java_version')}
                />
              </div>

              <div className="setting-item">
                <div className="setting-info">
                  <div className="setting-label">{t('ui.maximum_game_memory')}</div>
                  <div className="setting-desc">{t('ui.maximum_memory_for_the_game_gb')}</div>
                </div>
                <Select
                  value={settings.memory}
                  options={memoryOptions}
                  onChange={(value) => update({ memory: value })}
                  ariaLabel={t('ui.maximum_game_memory')}
                />
              </div>

              <div className="setting-item">
                <div className="setting-info">
                  <div className="setting-label">{t('ui.window_mode')}</div>
                  <div className="setting-desc">{t('ui.window_mode_used_when_the_game_starts')}</div>
                </div>
                <Select
                  value={settings.windowMode}
                  options={[
                    { value: 'global', label: t('ui.use_global_setting') },
                    { value: 'fullscreen', label: t('ui.fullscreen') },
                    { value: 'windowed', label: t('ui.windowed') },
                    { value: 'borderless', label: t('ui.borderless_window') },
                    { value: 'minimized', label: t('ui.minimize') },
                  ]}
                  onChange={(value) => update({ windowMode: value })}
                  ariaLabel={t('ui.window_mode')}
                />
              </div>

              <div className="setting-item">
                <div className="setting-info">
                  <div className="setting-label">{t('ui.default_launch_state')}</div>
                  <div className="setting-desc">{t('ui.default_state_of_the_launch_game_button')}</div>
                </div>
                <Select
                  value={settings.startupMode}
                  options={[
                    { value: 'default', label: t('ui.main_window_normal') },
                    { value: 'join', label: t('ui.join_server') },
                  ]}
                  onChange={(value) => update({ startupMode: value })}
                  ariaLabel={t('ui.default_launch_state')}
                />
              </div>

              <div
                className={`setting-item${settings.startupMode === 'join' ? ' visible' : ''}`}
                id="version-server-ip-container"
                ref={serverRef}
              >
                <div className="setting-info">
                  <div className="setting-label">{t('ui.server_address')}</div>
                  <div className="setting-desc">{t('ui.server_to_join_e_g_mc_caellab_com_required')}</div>
                </div>
                <input
                  type="text"
                  id="version-server-ip"
                  className="setting-input"
                  placeholder="mc.caellab.com"
                  spellCheck={false}
                  value={settings.serverIp}
                  onChange={(event) => update({ serverIp: event.target.value }, false)}
                />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
