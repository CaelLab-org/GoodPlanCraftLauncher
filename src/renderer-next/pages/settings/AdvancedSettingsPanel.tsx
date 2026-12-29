import { useState, type KeyboardEvent } from 'react';
import { t } from '../../../i18n';
import { Select } from '../../components/Select';
import { useDialog } from '../../state/dialog';
import { useSettings } from '../../state/settings';
import { useToast } from '../../state/toast';

const RETENTION_MAX: Record<string, number> = {
  hour: 23,
  day: 30,
  month: 11,
  year: 10,
};

export function AdvancedSettingsPanel() {
  const { settings, update } = useSettings();
  const { confirm } = useDialog();
  const { show: showToast } = useToast();

  const [developerChecked, setDeveloperChecked] = useState<boolean | null>(null);
  const [retentionHidden, setRetentionHidden] = useState(false);
  const [retentionValue, setRetentionValue] = useState<string | null>(null);
  const [jvmArgs, setJvmArgs] = useState<string | null>(null);

  const preventMultiple: boolean = settings?.advanced?.preventMultipleLaunch !== false;
  const renderer: string = settings?.advanced?.renderer === 'web' ? 'web' : 'react';
  const developerMode: boolean = settings?.advanced?.developerMode === true;
  const autoClearLogs: boolean = settings?.advanced?.autoClearLogs !== false;
  const storedUnit: string = String(settings?.advanced?.logRetentionUnit || 'day');
  const retentionUnit: string = ['hour', 'day', 'month', 'year'].includes(storedUnit) ? storedUnit : 'day';
  const storedRetention: string = String(settings?.advanced?.logRetentionValue || 7);
  const currentRetention: string = retentionValue ?? storedRetention;
  const gcPreset: string = settings?.game?.gcPreset || 'default';
  const storedJvm: string = settings?.game?.jvmArgs || '';
  const currentJvm: string = jvmArgs ?? storedJvm;
  const showExternal: boolean = settings?.general?.showExternalLogin === true;
  const currentDeveloper: boolean = developerChecked ?? developerMode;

  const changeDeveloper = async (next: boolean): Promise<void> => {
    setDeveloperChecked(next);
    if (next) {
      const confirmed: boolean = await confirm({
        title: t('ui.enable_developer_mode'),
        message: t('ui.enable_it_now_gpcl_must_restart_for_the_change_to_take_effect_developer_eaf0f5'),
      });
      if (!confirmed) {
        setDeveloperChecked(false);
        return;
      }
      await update((draft) => {
        draft.advanced.developerMode = true;
      });
      if (window.gpcl && window.gpcl.restartApp) {
        try {
          await window.gpcl.restartApp();
        } catch {
          showToast('ui.restart_failed', t('ui.could_not_restart_automatically_please_restart_gpcl_manually'), 'error');
          setDeveloperChecked(false);
        }
      } else {
        showToast('ui.restart_failed', t('ui.could_not_restart_automatically_please_restart_gpcl_manually'), 'error');
        setDeveloperChecked(false);
      }
      return;
    }
    await update((draft) => {
      draft.advanced.developerMode = false;
    });
    setDeveloperChecked(false);
    if (window.gpcl && window.gpcl.setDeveloperMode) {
      await window.gpcl.setDeveloperMode(false);
    }
  };

  const changeRenderer = async (next: string): Promise<void> => {
    if (next === renderer) return;
    const confirmed: boolean = await confirm({
      title: t('ui.how_should_gpcl_render'),
      message: t('ui.restart_to_switch_renderer'),
    });
    if (!confirmed) return;
    await update((draft) => {
      draft.advanced.renderer = next;
    });
    if (window.gpcl && window.gpcl.restartApp) {
      try {
        await window.gpcl.restartApp();
        return;
      } catch {}
    }
    showToast('ui.restart_failed', t('ui.could_not_restart_automatically_please_restart_gpcl_manually'), 'error');
  };

  const commitRetention = async (): Promise<void> => {
    if (retentionValue === null) return;
    let value: number = parseInt(retentionValue, 10);
    if (Number.isNaN(value) || value < 1) value = 1;
    else if (value > RETENTION_MAX[retentionUnit]) value = RETENTION_MAX[retentionUnit];
    setRetentionValue(String(value));
    await update((draft) => {
      draft.advanced.logRetentionValue = value;
    });
  };

  const changeRetentionUnit = async (unit: string): Promise<void> => {
    let value: number = parseInt(currentRetention, 10);
    if (Number.isNaN(value) || value < 1) value = 1;
    if (value > RETENTION_MAX[unit]) value = RETENTION_MAX[unit];
    setRetentionValue(String(value));
    await update((draft) => {
      draft.advanced.logRetentionUnit = unit;
      draft.advanced.logRetentionValue = value;
    });
  };

  const commitJvmArgs = (): void => {
    if (jvmArgs === null) return;
    const trimmed: string = jvmArgs.trim();
    if (trimmed === storedJvm) return;
    void update((draft) => {
      draft.game.jvmArgs = trimmed;
    });
  };

  const retentionUnits = [
    { value: 'hour', label: t('ui.hours') },
    { value: 'day', label: t('ui.days') },
    { value: 'month', label: t('ui.months') },
    { value: 'year', label: t('ui.years') },
  ];
  const gcPresets = [
    { value: 'default', label: t('ui.default') },
    { value: 'g1gc', label: t('ui.g1gc_tuning') },
  ];

  const keyHandler = (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>): void => {
    if (event.key === 'Enter') event.currentTarget.blur();
  };

  return (
    <div id="settings-content-advanced" className="settings-content-panel active">
      <div className="settings-page-inner">
        <div className="settings-group">
          <h2 className="settings-group-title">{t('ui.advanced_2')}</h2>
          <p className="settings-group-desc">{t('ui.launch_behavior_logs_and_java_arguments')}</p>

          <div className="setting-card setting-card--group">
            <div className="setting-card-head">
              <span className="setting-card-icon"><span className="icon icon-gear" /></span>
              <div>
                <div className="setting-card-title">{t('ui.launch_and_logs')}</div>
                <div className="setting-card-desc">{t('ui.launcher_behavior')}</div>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.prevent_multiple_instances')}</div>
                <div className="setting-desc">{t('ui.keep_the_launcher_from_running_more_than_once')}</div>
              </div>
              <div className="setting-control">
                <label className="switch">
                  <input
                    type="checkbox"
                    id="prevent-multiple-launch"
                    checked={preventMultiple}
                    onChange={(event) => {
                      const checked: boolean = event.target.checked;
                      void update((draft) => {
                        draft.advanced.preventMultipleLaunch = checked;
                      });
                    }}
                  />
                  <span className="slider" />
                </label>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.how_should_gpcl_render')}</div>
                <div className="setting-desc">{t('ui.restart_after_switching_the_renderer')}</div>
              </div>
              <div className="setting-control">
                <Select
                  value={renderer}
                  options={[
                    { value: 'react', label: t('ui.react_new') },
                    { value: 'web', label: t('ui.web_legacy') },
                  ]}
                  ariaLabel={t('ui.how_should_gpcl_render')}
                  onChange={(value) => void changeRenderer(value)}
                />
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.developer_options')}</div>
                <div className="setting-desc">{t('ui.allow_devtools_the_context_menu_and_page_reloads')}</div>
              </div>
              <div className="setting-control">
                <label className="switch">
                  <input
                    type="checkbox"
                    id="developer-mode"
                    checked={currentDeveloper}
                    onChange={(event) => void changeDeveloper(event.target.checked)}
                  />
                  <span className="slider" />
                </label>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.clean_up_logs_automatically')}</div>
                <div className="setting-desc">{t('ui.delete_expired_log_files_at_startup')}</div>
              </div>
              <div className="setting-control">
                <label className="switch">
                  <input
                    type="checkbox"
                    id="auto-clear-logs"
                    checked={autoClearLogs}
                    onChange={(event) => {
                      const checked: boolean = event.target.checked;
                      setRetentionHidden(!checked);
                      void update((draft) => {
                        draft.advanced.autoClearLogs = checked;
                      });
                    }}
                  />
                  <span className="slider" />
                </label>
              </div>
            </div>

            <div id="log-retention-container" className={`setting-row setting-row-indent${retentionHidden ? ' hidden' : ''}`}>
              <div className="setting-left">
                <div className="setting-label">{t('ui.keep_logs_for')}</div>
                <div className="setting-desc">{t('ui.how_long_log_files_are_kept')}</div>
              </div>
              <div className="setting-control">
                <input
                  type="number"
                  id="log-retention-value"
                  className="num-display"
                  min={1}
                  value={currentRetention}
                  onChange={(event) => setRetentionValue(event.target.value)}
                  onBlur={() => void commitRetention()}
                  onKeyDown={keyHandler}
                />
                <Select
                  value={retentionUnit}
                  options={retentionUnits}
                  ariaLabel={t('ui.keep_logs_for')}
                  className="small"
                  onChange={(value) => void changeRetentionUnit(value)}
                />
              </div>
            </div>
          </div>

          <div className="setting-card setting-card--group">
            <div className="setting-card-head">
              <span className="setting-card-icon"><span className="icon icon-bolt" /></span>
              <div>
                <div className="setting-card-title">{t('ui.java_advanced')}</div>
                <div className="setting-card-desc">{t('ui.don_t_change_these_unless_you_know_what_you_re_doing_bad_arguments_can_s_d8e975')}</div>
              </div>
            </div>

            <div className="setting-row setting-row-stack">
              <div className="setting-left">
                <div className="setting-label">{t('ui.custom_jvm_arguments')}</div>
                <div className="setting-desc">{t('ui.space_separated_quotes_supported_leave_empty_for_defaults')}</div>
              </div>
              <div className="setting-control-column">
                <textarea
                  id="settings-jvm-args"
                  className="setting-input setting-textarea"
                  rows={3}
                  placeholder="-XX:+UseG1GC"
                  spellCheck={false}
                  value={currentJvm}
                  onChange={(event) => setJvmArgs(event.target.value)}
                  onBlur={commitJvmArgs}
                />
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.memory_2')}</div>
                <div className="setting-desc">{t('ui.g1gc_tuning_appends_a_set_of_common_garbage_collection_flags')}</div>
              </div>
              <div className="setting-control">
                <Select
                  value={gcPreset}
                  options={gcPresets}
                  ariaLabel={t('ui.memory_2')}
                  onChange={(value) => {
                    void update((draft) => {
                      draft.game.gcPreset = value;
                    });
                  }}
                />
              </div>
            </div>
          </div>

          <div className="setting-card setting-card--group">
            <div className="setting-card-head">
              <span className="setting-card-icon"><span className="icon icon-globe" /></span>
              <div>
                <div className="setting-card-title">{t('ui.external_sign_in_settings')}</div>
                <div className="setting-card-desc">{t('ui.external_sign_in_settings_desc')}</div>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.show_external_sign_in')}</div>
                <div className="setting-desc">{t('ui.show_external_sign_in_desc')}</div>
              </div>
              <div className="setting-control">
                <label className="switch">
                  <input
                    type="checkbox"
                    id="show-external-login"
                    checked={showExternal}
                    onChange={(event) => {
                      const checked: boolean = event.target.checked;
                      void update((draft) => {
                        draft.general.showExternalLogin = checked;
                      });
                    }}
                  />
                  <span className="slider" />
                </label>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
