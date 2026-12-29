import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { docsUrl, t } from '../../../i18n';
import type { AppSettings } from '../../../types';
import { Select } from '../../components/Select';
import { useDialog } from '../../state/dialog';
import { useSettings } from '../../state/settings';
import { useToast } from '../../state/toast';

interface SystemMemory {
  totalMB: number;
  freeMB: number;
  autoMemoryMB: number;
}

function clampNumber(raw: string, fallback: number, min: number, max: number): number {
  const parsed: number = parseInt(raw, 10);
  const value: number = Number.isNaN(parsed) ? fallback : parsed;
  return Math.min(max, Math.max(min, value));
}

export function GameSettingsPanel() {
  const { settings, update } = useSettings();
  const { confirm } = useDialog();
  const { show: showToast } = useToast();

  const [memory, setMemory] = useState<SystemMemory | null>(null);
  const [sliderGB, setSliderGB] = useState<number | null>(null);
  const [widthInput, setWidthInput] = useState<string | null>(null);
  const [heightInput, setHeightInput] = useState<string | null>(null);
  const [titleInput, setTitleInput] = useState<string | null>(null);
  const initialized = useRef(false);
  const memoryRef = useRef<SystemMemory | null>(null);

  useEffect(() => {
    memoryRef.current = memory;
  }, [memory]);

  useEffect(() => {
    let active = true;
    const poll = async (): Promise<void> => {
      try {
        const info: SystemMemory = await window.gpcl.getSystemMemory();
        if (active) setMemory(info);
      } catch {
        if (active && !memoryRef.current) {
          setMemory({ totalMB: 0, freeMB: 0, autoMemoryMB: 0 });
        }
      }
    };
    void poll();
    const timer = window.setInterval(() => {
      if (active) void poll();
    }, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const maxGB: number = memory && memory.totalMB > 0 ? Math.max(2, Math.floor(memory.totalMB / 1024) - 1) : 16;

  useEffect(() => {
    if (initialized.current || !settings || !memory) return;
    initialized.current = true;
    const stored: string = String(settings.game?.memory ?? 'auto');
    const customGB: number = parseInt(stored, 10);
    const fallbackGB: number = Math.round((memory.autoMemoryMB || 4096) / 1024);
    const limit: number = memory.totalMB > 0 ? Math.max(2, Math.floor(memory.totalMB / 1024) - 1) : 16;
    setSliderGB(Math.min(limit, Math.max(1, Number.isNaN(customGB) ? fallbackGB : Math.round(customGB))));
  }, [settings, memory]);

  const saveGame = (mutate: (game: AppSettings['game']) => void): void => {
    void update((draft) => mutate(draft.game));
  };

  const autoMode: boolean = String(settings?.game?.memory ?? 'auto') === 'auto';
  const customGB: number = sliderGB ?? 4;
  const ready: boolean = memory !== null;
  const allocMB: number = autoMode ? (memory?.autoMemoryMB || 1024) : customGB * 1024;
  const allocLabel: string = ready ? `${(allocMB / 1024).toFixed(1)} GB${autoMode ? t('ui.automatic') : ''}` : '--';
  const freeLabel: string = ready && memory!.freeMB > 0 ? `${(memory!.freeMB / 1024).toFixed(1)} GB` : '--';
  const totalGB: number = ready ? memory!.totalMB / 1024 : 0;
  const usedGB: number = ready ? (memory!.totalMB - memory!.freeMB) / 1024 : 0;
  const usageLabel: string = totalGB > 0 ? `${usedGB.toFixed(1)} GB / ${totalGB.toFixed(1)} GB` : '-- / --';
  const usageWidth: string = `${totalGB > 0 ? Math.min(100, (usedGB / totalGB) * 100) : 0}%`;
  const lowFree: boolean = ready && memory!.freeMB > 0 && memory!.freeMB < 4096;
  const warningText: string = autoMode
    ? t('ui.available_memory_is_low_so_the_automatic_value_was_reduced_consider_clos_3a1baa')
    : t('ui.available_memory_is_low_the_custom_value_may_exceed_it_consider_closing_b560f5');

  const windowMode: string = settings?.game?.windowMode || 'windowed';
  const windowSize: string = settings?.game?.windowSize || 'default';
  const storedWidth: string = String(settings?.game?.windowWidth || 854);
  const storedHeight: string = String(settings?.game?.windowHeight || 480);
  const storedTitle: string = typeof settings?.game?.windowTitle === 'string'
    ? settings.game.windowTitle
    : 'Minecraft {mc_version} (GPCL)';
  const keepWindowTitle: boolean = settings?.game?.keepWindowTitle === true;
  const autoLanguage: boolean = settings?.game?.autoLanguage !== false;
  const gameLanguage: string = settings?.game?.language || 'zh_cn';
  const processPriority: string = settings?.game?.processPriority || 'normal';
  const launcherVisibility: string = settings?.game?.launcherVisibility || 'keep';
  const versionIsolation: string = settings?.game?.versionIsolation || 'all';

  const statsRecord: boolean = settings?.stats?.record !== false;
  const statsNotify: boolean = settings?.stats?.achievementNotify !== false;
  const statsSound: boolean = settings?.stats?.achievementSound !== false;
  const statsDisplay: string = ['off', 'low', 'medium', 'high'].includes(String(settings?.stats?.display))
    ? String(settings?.stats?.display)
    : 'low';

  const windowModeOptions = [
    { value: 'fullscreen', label: t('ui.fullscreen') },
    { value: 'windowed', label: t('ui.windowed') },
    { value: 'borderless', label: t('ui.borderless_window') },
    { value: 'minimized', label: t('ui.minimize') },
  ];
  const windowSizeOptions = [
    { value: 'default', label: t('ui.default') },
    { value: '1280x720', label: '1280 × 720' },
    { value: '1600x900', label: '1600 × 900' },
    { value: '1920x1080', label: '1920 × 1080' },
    { value: 'custom', label: t('ui.custom') },
  ];
  const gameLanguageOptions = [
    { value: 'zh_cn', label: t('ui.chinese_mainland_china') },
    { value: 'zh_tw', label: '繁體中文（台灣）' },
    { value: 'zh_hk', label: '繁體中文（香港）' },
    { value: 'en_us', label: 'English (US)' },
    { value: 'en_gb', label: 'English (UK)' },
    { value: 'ja_jp', label: '日本語' },
    { value: 'ko_kr', label: '한국어' },
    { value: 'fr_fr', label: 'Français' },
    { value: 'de_de', label: 'Deutsch' },
    { value: 'ru_ru', label: 'Русский' },
    { value: 'es_es', label: 'Español (España)' },
    { value: 'es_mx', label: 'Español (México)' },
    { value: 'pt_br', label: 'Português (Brasil)' },
    { value: 'it_it', label: 'Italiano' },
    { value: 'pl_pl', label: 'Polski' },
    { value: 'tr_tr', label: 'Türkçe' },
    { value: 'vi_vn', label: 'Tiếng Việt' },
    { value: 'th_th', label: 'ไทย' },
  ];
  const processPriorityOptions = [
    { value: 'low', label: t('ui.low') },
    { value: 'normal', label: t('ui.medium_default') },
    { value: 'high', label: t('ui.high') },
  ];
  const versionIsolationOptions = [
    { value: 'off', label: t('ui.isolation_off') },
    { value: 'modded', label: t('ui.isolation_modded') },
    { value: 'nonRelease', label: t('ui.isolation_non_release') },
    { value: 'moddedAndNonRelease', label: t('ui.isolation_modded_non_release') },
    { value: 'all', label: t('ui.isolation_all') },
  ];
  const statsDisplayOptions = [
    { value: 'off', label: t('ui.stats_display_off') },
    { value: 'low', label: t('ui.stats_display_low') },
    { value: 'medium', label: t('ui.stats_display_medium') },
    { value: 'high', label: t('ui.stats_display_high') },
  ];

  const setMemoryMode = (auto: boolean): void => {
    saveGame((game) => {
      game.memory = auto ? 'auto' : String(sliderGB ?? 4);
    });
  };

  const saveMemoryValue = (): void => {
    if (autoMode) return;
    saveGame((game) => {
      game.memory = String(sliderGB ?? 4);
    });
  };

  const commitWindowSize = (): void => {
    if (widthInput === null && heightInput === null) return;
    const width: number = clampNumber(widthInput ?? storedWidth, 854, 320, 7680);
    const height: number = clampNumber(heightInput ?? storedHeight, 480, 240, 4320);
    setWidthInput(String(width));
    setHeightInput(String(height));
    saveGame((game) => {
      game.windowWidth = width;
      game.windowHeight = height;
    });
  };

  const commitWindowTitle = (): void => {
    if (titleInput === null) return;
    const nextTitle: string = titleInput.trim();
    setTitleInput(nextTitle);
    if (nextTitle === storedTitle) return;
    saveGame((game) => {
      game.windowTitle = nextTitle;
    });
    if (nextTitle) {
      showToast(
        'ui.saved',
        t('ui.the_new_window_title_takes_effect_the_next_time_you_launch_the_game'),
        'success',
        'window-title-saved',
      );
    } else {
      showToast(
        'ui.custom_title_disabled',
        t('ui.leave_empty_to_keep_the_game_window_title_unchanged'),
        'info',
        'window-title-off',
      );
    }
  };

  const clearStatistics = async (): Promise<void> => {
    const first: boolean = await confirm({
      title: t('ui.stats_clear_title'),
      message: t('ui.stats_clear_message'),
      confirmText: t('ui.stats_clear_continue'),
      cancelText: t('ui.cancel'),
    });
    if (!first) return;
    const second: boolean = await confirm({
      title: t('ui.stats_clear_title'),
      message: t('ui.stats_clear_confirm'),
      confirmText: t('ui.stats_clear_confirm_button'),
      cancelText: t('ui.cancel'),
    });
    if (!second) return;
    try {
      const result: any = await window.gpcl.clearStats();
      if (result && result.success) {
        showToast('ui.stats_cleared', '', 'success');
      } else {
        showToast('ui.stats_clear_failed', '', 'error');
      }
    } catch {
      showToast('ui.stats_clear_failed', '', 'error');
    }
  };

  const titleHelp = (event: MouseEvent<HTMLAnchorElement>): void => {
    event.preventDefault();
    if (window.gpcl && window.gpcl.openExternal) {
      void window.gpcl.openExternal(docsUrl('magic-words/'));
    }
  };

  return (
    <div id="settings-content-game" className="settings-content-panel active">
      <div className="settings-page-inner">
        <div className="settings-group">
          <h2 className="settings-group-title">{t('ui.game_settings')}</h2>
          <p className="settings-group-desc">{t('ui.memory_window_and_launch_options')}</p>

          <div className="setting-card setting-card--group">
            <div className="setting-card-head">
              <span className="setting-card-icon"><span className="icon icon-thread" /></span>
              <div>
                <div className="setting-card-title">{t('ui.memory_allocation')}</div>
                <div className="setting-card-desc">{t('ui.automatic_mode_leaves_headroom_for_the_system_based_on_installed_memory')}</div>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.allocation_mode')}</div>
                <div className="setting-desc">{t('ui.managed_by_gpcl_or_set_a_manual_limit')}</div>
              </div>
              <div className="setting-control">
                <div className="segmented" id="settings-memory-mode">
                  <label>
                    <input
                      type="radio"
                      name="memory-mode"
                      value="auto"
                      checked={autoMode}
                      onChange={() => setMemoryMode(true)}
                    />
                    <span>{t('ui.automatic_2')}</span>
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="memory-mode"
                      value="custom"
                      checked={!autoMode}
                      onChange={() => setMemoryMode(false)}
                    />
                    <span>{t('ui.custom')}</span>
                  </label>
                </div>
              </div>
            </div>

            <div className={`setting-row${autoMode ? ' hidden' : ''}`} id="memory-custom-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.custom_limit')}</div>
                <div className="setting-desc">{t('ui.drag_to_set_the_maximum_memory_for_the_game')}</div>
              </div>
              <div className="setting-control setting-control-slider">
                <input
                  type="range"
                  id="settings-memory-slider"
                  className="range-input"
                  min={1}
                  max={maxGB}
                  step={1}
                  value={customGB}
                  disabled={autoMode}
                  onChange={(event) => setSliderGB(Math.min(maxGB, Math.max(1, parseInt(event.target.value, 10) || 1)))}
                  onMouseUp={saveMemoryValue}
                  onTouchEnd={saveMemoryValue}
                  onKeyUp={saveMemoryValue}
                  onBlur={saveMemoryValue}
                />
                <span className="range-value" id="settings-memory-value">{`${customGB} GB`}</span>
              </div>
            </div>

            <div className="memory-usage">
              <div className="memory-usage-head">
                <span>{t('ui.system_memory_used_total')}</span>
                <span id="memory-usage-label">{usageLabel}</span>
              </div>
              <div className="memory-usage-track">
                <div className="memory-usage-used" id="memory-usage-used" style={{ width: usageWidth }} />
              </div>
              <div className="memory-usage-foot">
                <span>
                  <span>{t('ui.available_now')}</span>
                  {' '}
                  <b id="memory-free-label">{freeLabel}</b>
                </span>
                <span>
                  <span>{t('ui.gpcl_will_allocate')}</span>
                  {' '}
                  <b id="memory-alloc-label">{allocLabel}</b>
                </span>
              </div>
            </div>
            <div className={`setting-hint memory-warning${lowFree ? '' : ' hidden'}`} id="memory-warning">
              {warningText}
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.optimize_memory_before_launching')}</div>
                <div className="setting-desc">{t('ui.free_gpcl_s_own_memory_before_launch_running_games_are_not_affected')}</div>
              </div>
              <div className="setting-control">
                <label className="switch">
                  <input
                    type="checkbox"
                    id="optimize-before-launch"
                    checked={settings?.game?.optimizeBeforeLaunch === true}
                    onChange={(event) => saveGame((game) => { game.optimizeBeforeLaunch = event.target.checked; })}
                  />
                  <span className="slider" />
                </label>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.auto_memory_management')}</div>
                <div className="setting-desc">{t('ui.auto_memory_management_desc')}</div>
              </div>
              <div className="setting-control">
                <label className="switch">
                  <input
                    type="checkbox"
                    id="auto-memory-manage"
                    checked={settings?.game?.autoMemoryManage !== false}
                    onChange={(event) => saveGame((game) => { game.autoMemoryManage = event.target.checked; })}
                  />
                  <span className="slider" />
                </label>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.settings_caellab_integration')}</div>
                <div className="setting-desc">{t('ui.settings_caellab_integration_desc')}</div>
              </div>
              <div className="setting-control">
                <label className="switch">
                  <input
                    type="checkbox"
                    id="caellab-integration"
                    checked={settings?.game?.caellabIntegration === true}
                    onChange={(event) => saveGame((game) => { game.caellabIntegration = event.target.checked; })}
                  />
                  <span className="slider" />
                </label>
              </div>
            </div>
          </div>

          <div className="setting-card setting-card--group">
            <div className="setting-card-head">
              <span className="setting-card-icon"><span className="icon icon-gamepad" /></span>
              <div>
                <div className="setting-card-title">{t('ui.display')}</div>
                <div className="setting-card-desc">{t('ui.window_mode_size_and_title')}</div>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.window_mode')}</div>
                <div className="setting-desc">{t('ui.window_mode_used_when_the_game_starts')}</div>
              </div>
              <div className="setting-control">
                <Select
                  value={windowMode}
                  options={windowModeOptions}
                  ariaLabel={t('ui.window_mode')}
                  onChange={(value) => saveGame((game) => { game.windowMode = value; })}
                />
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.window_size')}</div>
                <div className="setting-desc">{t('ui.game_resolution_in_windowed_mode')}</div>
              </div>
              <div className="setting-control">
                <Select
                  value={windowSize}
                  options={windowSizeOptions}
                  ariaLabel={t('ui.window_size')}
                  onChange={(value) => saveGame((game) => { game.windowSize = value; })}
                />
              </div>
            </div>

            <div className={`setting-row${windowSize === 'custom' ? '' : ' hidden'}`} id="window-size-custom-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.custom_size')}</div>
                <div className="setting-desc">{t('ui.width_height_px')}</div>
              </div>
              <div className="setting-control">
                <input
                  type="number"
                  id="settings-window-width"
                  className="num-display"
                  min={320}
                  max={7680}
                  value={widthInput ?? storedWidth}
                  onChange={(event) => setWidthInput(event.target.value)}
                  onBlur={commitWindowSize}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                  }}
                />
                <span className="size-sep">×</span>
                <input
                  type="number"
                  id="settings-window-height"
                  className="num-display"
                  min={240}
                  max={4320}
                  value={heightInput ?? storedHeight}
                  onChange={(event) => setHeightInput(event.target.value)}
                  onBlur={commitWindowSize}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                  }}
                />
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.game_window_title')}</div>
                <div className="setting-desc">{t('ui.supports_magic_words_such_as_mc_version_and_time')}</div>
              </div>
              <div className="setting-control setting-control-wide">
                <input
                  type="text"
                  id="settings-window-title"
                  className="setting-input"
                  placeholder="Minecraft {mc_version} (GPCL)"
                  spellCheck={false}
                  value={titleInput ?? storedTitle}
                  onChange={(event) => setTitleInput(event.target.value)}
                  onBlur={commitWindowTitle}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                  }}
                />
              </div>
            </div>
            <div className="setting-hint">
              {t('ui.available_2')}
              <code>{'{mc_version}'}</code>
              {' '}
              <code>{'{mc_id}'}</code>
              {' '}
              <code>{'{username}'}</code>
              {' '}
              <code>{'{gpcl_version}'}</code>
              {' '}
              <code>{'{date}'}</code>
              {' '}
              <code>{'{time}'}</code>
              {' '}
              <code>{'{datetime}'}</code>
              {' '}
              <code>{'{java}'}</code>
              {' '}
              <code>{'{memory}'}</code>
              {' '}
              <a href="#" id="window-title-help" onClick={titleHelp}>{t('ui.magic_words')}</a>
              <br />
              {t('ui.leave_empty_to_keep_the_game_window_title_unchanged')}
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.keep_this_name_when_possible')}</div>
                <div className="setting-desc">{t('ui.when_off_the_title_is_corrected_for_20_seconds_after_the_window_appears_baa262')}</div>
              </div>
              <div className="setting-control">
                <label className="switch">
                  <input
                    type="checkbox"
                    id="settings-keep-window-title"
                    checked={keepWindowTitle}
                    onChange={(event) => saveGame((game) => { game.keepWindowTitle = event.target.checked; })}
                  />
                  <span className="slider" />
                </label>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.set_the_game_language_automatically')}</div>
                <div className="setting-desc">{t('ui.write_the_selected_language_into_options_txt_before_each_launch_when_off_a35af2')}</div>
              </div>
              <div className="setting-control">
                <label className="switch">
                  <input
                    type="checkbox"
                    id="settings-auto-language"
                    checked={autoLanguage}
                    onChange={(event) => saveGame((game) => { game.autoLanguage = event.target.checked; })}
                  />
                  <span className="slider" />
                </label>
              </div>
            </div>

            <div className={`setting-row${autoLanguage ? '' : ' hidden'}`} id="game-language-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.game_language')}</div>
                <div className="setting-desc">{t('ui.written_to_options_txt_before_launch_this_becomes_the_in_game_language')}</div>
              </div>
              <div className="setting-control">
                <Select
                  value={gameLanguage}
                  options={gameLanguageOptions}
                  ariaLabel={t('ui.game_language')}
                  dropdownClassName="custom-select-dropdown--scroll"
                  onChange={(value) => saveGame((game) => { game.language = value; })}
                />
              </div>
            </div>
          </div>

          <div className="setting-card setting-card--group">
            <div className="setting-card-head">
              <span className="setting-card-icon"><span className="icon icon-sliders" /></span>
              <div>
                <div className="setting-card-title">{t('ui.launch_behavior')}</div>
                <div className="setting-card-desc">{t('ui.game_process_and_launcher_window')}</div>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.process_priority')}</div>
                <div className="setting-desc">{t('ui.let_the_game_compete_for_cpu_or_leave_resources_for_other_programs')}</div>
              </div>
              <div className="setting-control">
                <Select
                  value={processPriority}
                  options={processPriorityOptions}
                  ariaLabel={t('ui.process_priority')}
                  onChange={(value) => saveGame((game) => { game.processPriority = value; })}
                />
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.launcher_visibility')}</div>
                <div className="setting-desc">{t('ui.what_to_do_with_the_launcher_window_after_the_game_starts')}</div>
              </div>
              <div className="setting-control">
                <div className="segmented" id="settings-launcher-visibility">
                  <label>
                    <input
                      type="radio"
                      name="launcher-visibility"
                      value="keep"
                      checked={launcherVisibility === 'keep'}
                      onChange={() => saveGame((game) => { game.launcherVisibility = 'keep'; })}
                    />
                    <span>{t('ui.keep_unchanged')}</span>
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="launcher-visibility"
                      value="minimize"
                      checked={launcherVisibility === 'minimize'}
                      onChange={() => saveGame((game) => { game.launcherVisibility = 'minimize'; })}
                    />
                    <span>{t('ui.minimize')}</span>
                  </label>
                </div>
              </div>
            </div>
          </div>

          <div className="setting-card setting-card--group">
            <div className="setting-card-head">
              <span className="setting-card-icon"><span className="icon icon-box" /></span>
              <div>
                <div className="setting-card-title">{t('ui.version_isolation')}</div>
                <div className="setting-card-desc">{t('ui.default_version_isolation_desc')}</div>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.default_version_isolation')}</div>
                <div className="setting-desc">{t('ui.version_isolation_desc')}</div>
              </div>
              <div className="setting-control setting-control-wide">
                <Select
                  value={versionIsolation}
                  options={versionIsolationOptions}
                  ariaLabel={t('ui.default_version_isolation')}
                  onChange={(value) => saveGame((game) => { game.versionIsolation = value; })}
                />
              </div>
            </div>
          </div>

          <div className="setting-card setting-card--group" id="stats-settings-card">
            <div className="setting-card-head">
              <span className="setting-card-icon"><span className="icon icon-star" /></span>
              <div>
                <div className="setting-card-title">{t('ui.stats_settings_title')}</div>
                <div className="setting-card-desc">{t('ui.stats_settings_desc')}</div>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.stats_record')}</div>
                <div className="setting-desc">{t('ui.stats_record_desc')}</div>
              </div>
              <div className="setting-control">
                <label className="switch">
                  <input
                    type="checkbox"
                    id="stats-record-toggle"
                    checked={statsRecord}
                    onChange={(event) => void update((draft) => { draft.stats.record = event.target.checked; })}
                  />
                  <span className="slider" />
                </label>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.stats_display')}</div>
                <div className="setting-desc">{t('ui.stats_display_desc')}</div>
              </div>
              <div className="setting-control">
                <Select
                  value={statsDisplay}
                  options={statsDisplayOptions}
                  ariaLabel={t('ui.stats_display')}
                  onChange={(value) => {
                    void update((draft) => { draft.stats.display = value; });
                    window.dispatchEvent(new CustomEvent('gpcl-stats-changed'));
                  }}
                />
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.stats_achievement_notify')}</div>
                <div className="setting-desc">{t('ui.stats_achievement_notify_desc')}</div>
              </div>
              <div className="setting-control">
                <label className="switch">
                  <input
                    type="checkbox"
                    id="stats-notify-toggle"
                    checked={statsNotify}
                    onChange={(event) => {
                      void update((draft) => { draft.stats.achievementNotify = event.target.checked; });
                      window.dispatchEvent(new CustomEvent('gpcl-stats-changed'));
                    }}
                  />
                  <span className="slider" />
                </label>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.stats_achievement_sound')}</div>
                <div className="setting-desc">{t('ui.stats_achievement_sound_desc')}</div>
              </div>
              <div className="setting-control">
                <label className="switch">
                  <input
                    type="checkbox"
                    id="stats-sound-toggle"
                    checked={statsSound}
                    disabled={!statsNotify}
                    onChange={(event) => {
                      void update((draft) => { draft.stats.achievementSound = event.target.checked; });
                      window.dispatchEvent(new CustomEvent('gpcl-stats-changed'));
                    }}
                  />
                  <span className="slider" />
                </label>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.stats_open_page')}</div>
                <div className="setting-desc">{t('ui.stats_open_page_desc')}</div>
              </div>
              <div className="setting-control">
                <button
                  id="stats-open-button"
                  className="setting-btn"
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('gpcl-open-stats'))}
                >
                  {t('ui.stats_open')}
                </button>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.stats_clear')}</div>
                <div className="setting-desc">{t('ui.stats_clear_desc')}</div>
              </div>
              <div className="setting-control">
                <button
                  id="stats-clear-button"
                  className="setting-btn stats-clear-btn"
                  type="button"
                  onClick={() => void clearStatistics()}
                >
                  {t('ui.stats_clear_button')}
                </button>
              </div>
            </div>

            <div className="setting-hint">{t('ui.stats_settings_note')}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
