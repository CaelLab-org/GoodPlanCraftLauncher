import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { LOCALES, getLocaleMeta, t } from '../../i18n';
import { foldText } from '../../shared';
import { Select } from '../components/Select';
import { useDialog } from '../state/dialog';
import { useLocalAvatar } from '../state/localAvatar';
import { useSettings } from '../state/settings';
import { useUpdate } from '../state/update';
import { GameSettingsPanel } from './settings/GameSettingsPanel';
import { DownloadSettingsPanel } from './settings/DownloadSettingsPanel';
import { AdvancedSettingsPanel } from './settings/AdvancedSettingsPanel';
import { AboutSettingsPanel } from './settings/AboutSettingsPanel';
import type { PageId } from '../App';

type SettingsTab = 'game' | 'compatibility' | 'appearance' | 'download' | 'advanced' | 'about';

const TABS: Array<{ id: SettingsTab; icon: string; label: string }> = [
  { id: 'game', icon: 'gamepad', label: 'ui.game' },
  { id: 'compatibility', icon: 'sliders', label: 'ui.compatibility' },
  { id: 'appearance', icon: 'palette', label: 'ui.appearance' },
  { id: 'download', icon: 'download', label: 'ui.download' },
  { id: 'advanced', icon: 'gear', label: 'ui.advanced' },
  { id: 'about', icon: 'info', label: 'ui.about' },
];

function applyThemeClass(theme: string): void {
  const light: boolean = theme === 'light';
  document.documentElement.classList.toggle('light-mode', light);
  document.body.classList.toggle('light-mode', light);
}

function applyStyleClass(style: string): void {
  const value: string = ['mc', 'advanced', 'minimal'].includes(style) ? style : 'advanced';
  document.body.classList.remove('style-mc', 'style-advanced', 'style-minimal');
  document.body.classList.add(`style-${value}`);
}

function applyScaleValue(scale: string): void {
  const factor: number = parseInt(scale, 10) / 100;
  document.documentElement.style.setProperty('--app-zoom', String(factor || 1));
  (document.body.style as any).zoom = factor;
}

const AVATAR_SIZE_MIN: number = 32;
const AVATAR_SIZE_MAX: number = 160;
const AVATAR_SIZE_DEFAULT: number = 50;

function clampAvatarSize(value: number): number {
  if (!Number.isFinite(value)) return AVATAR_SIZE_DEFAULT;
  return Math.min(AVATAR_SIZE_MAX, Math.max(AVATAR_SIZE_MIN, Math.round(value)));
}

interface LanguageChoice {
  code: string;
  name: string;
  detail: string;
}

function LanguagePicker() {
  const { settings } = useSettings();
  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const scrollActive = useRef(false);

  const systemCode: string = ((window.gpcl as any)?.initialI18n?.systemLocale as string) || 'zh-CN';
  const currentChoice: string = String(settings?.general?.language || 'auto');

  const choices = useMemo<LanguageChoice[]>(() => {
    const autoMeta = getLocaleMeta(systemCode);
    const list: LanguageChoice[] = [
      {
        code: 'auto',
        name: t('ui.follow_system_named', { name: autoMeta.nativeName }),
        detail: t('ui.use_the_operating_system_language'),
      },
    ];
    for (const meta of LOCALES) {
      list.push({
        code: meta.code,
        name: meta.nativeName,
        detail: meta.nativeName === meta.englishName ? meta.code : `${meta.englishName} · ${meta.code}`,
      });
    }
    return list;
  }, [systemCode]);

  const needle: string = foldText(query.trim());
  const items: LanguageChoice[] = needle
    ? choices.filter((item) => foldText(`${item.name} ${item.detail} ${item.code}`).includes(needle))
    : choices;
  const active: number = activeIndex < 0 ? -1 : Math.min(activeIndex, items.length - 1);

  const currentLabel: string = currentChoice === 'auto'
    ? t('ui.follow_system_named', { name: getLocaleMeta(systemCode).nativeName })
    : getLocaleMeta(currentChoice).nativeName;

  const close = useCallback(() => {
    setOpen(false);
    setOpenUp(false);
    setQuery('');
    setActiveIndex(-1);
  }, []);

  const openDropdown = () => {
    setOpen(true);
    setOpenUp(false);
    setQuery('');
    setActiveIndex(Math.max(0, choices.findIndex((item) => item.code === currentChoice)));
  };

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const trigger = triggerRef.current;
    const dropdown = dropdownRef.current;
    if (!trigger || !dropdown) return;
    const anchorRect: DOMRect = trigger.getBoundingClientRect();
    const dropHeight: number = dropdown.offsetHeight || dropdown.scrollHeight;
    const spaceBelow: number = window.innerHeight - anchorRect.bottom;
    const spaceAbove: number = anchorRect.top;
    setOpenUp(spaceBelow < dropHeight + 16 && spaceAbove > spaceBelow);
  }, [open]);

  useEffect(() => {
    if (!scrollActive.current) return;
    scrollActive.current = false;
    const node = listRef.current?.querySelector('.language-option.active') as HTMLElement | null;
    node?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) close();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, close]);

  const pick = async (code: string): Promise<void> => {
    close();
    if (code === currentChoice) return;
    const result: any = await window.gpcl.setLanguage(code);
    if (result && result.success) {
      try {
        sessionStorage.setItem('gpcl:restore', JSON.stringify({ page: 'settings', tab: 'appearance' }));
      } catch {}
      window.location.reload();
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!items.length) return;
      scrollActive.current = true;
      setActiveIndex((current) => {
        const base = current < 0 ? -1 : Math.min(current, items.length - 1);
        return (base + 1 + items.length) % items.length;
      });
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!items.length) return;
      scrollActive.current = true;
      setActiveIndex((current) => {
        const base = current < 0 ? -1 : Math.min(current, items.length - 1);
        return (base - 1 + items.length) % items.length;
      });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const item = items[active >= 0 ? active : 0];
      if (item) void pick(item.code);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  };

  return (
    <div className="custom-select language-select" id="settings-language-select" ref={rootRef}>
      <div
        ref={triggerRef}
        className={`custom-select-trigger${open ? ' active' : ''}`}
        id="settings-language-trigger"
        role="combobox"
        aria-expanded={open}
        aria-controls="settings-language-dropdown"
        onClick={(event) => {
          event.stopPropagation();
          if (open) close();
          else openDropdown();
        }}
      >
        <span className="custom-select-value" id="settings-language-value">{currentLabel}</span>
        <span className="custom-select-arrow icon icon-chevron" />
      </div>
      <div
        ref={dropdownRef}
        className={`custom-select-dropdown language-dropdown${open ? ' open' : ''}${openUp ? ' open-up' : ''}`}
        id="settings-language-dropdown"
      >
        <div className="language-search">
          <span className="icon icon-search" />
          <input
            ref={inputRef}
            type="text"
            id="settings-language-search"
            placeholder={t('ui.search_languages')}
            autoComplete="off"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={onKeyDown}
          />
        </div>
        <div className="language-options" id="settings-language-options" role="listbox" ref={listRef}>
          {items.length === 0 ? (
            <div className="language-empty">{t('ui.no_language_found')}</div>
          ) : (
            items.map((item, index) => (
              <div
                key={item.code}
                className={`language-option${item.code === currentChoice ? ' selected' : ''}${index === active ? ' active' : ''}`}
                role="option"
                data-code={item.code}
                aria-selected={item.code === currentChoice}
                onMouseDown={(event) => {
                  event.preventDefault();
                  void pick(item.code);
                }}
              >
                <span className="language-option-name">{item.name}</span>
                <span className="language-option-meta">{item.detail}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function ResetSettingsRow() {
  const { confirm } = useDialog();
  const [checked, setChecked] = useState(false);

  const onChange = async (next: boolean): Promise<void> => {
    setChecked(next);
    if (!next) return;
    const confirmed: boolean = await confirm({
      title: t('ui.reset_all_settings'),
      message: t('ui.reset_all_settings_to_their_defaults_this_will_restart_the_launcher'),
    });
    if (!confirmed) {
      setChecked(false);
      return;
    }
    try {
      const result: any = await window.gpcl.resetSettings();
      if (!result?.success) {
        setChecked(false);
        return;
      }
      if (window.gpcl.restartApp) await window.gpcl.restartApp();
    } catch {
      setChecked(false);
    }
  };

  return (
    <div id="settings-content-compatibility" className="settings-content-panel active">
      <div className="settings-page-inner">
        <div className="settings-group">
          <h2 className="settings-group-title">{t('ui.compatibility_2')}</h2>
          <p className="settings-group-desc">{t('ui.fix_launcher_compatibility_issues')}</p>
          <div className="setting-card setting-card--group">
            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.reset_all_settings')}</div>
                <div className="setting-desc">{t('ui.restore_every_setting_to_its_default_value_and_restart_the_launcher')}</div>
              </div>
              <div className="setting-control">
                <label className="toggle-switch">
                  <input
                    type="checkbox"
                    id="settings-reset-default"
                    checked={checked}
                    onChange={(event) => void onChange(event.target.checked)}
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

function AppearancePanel() {
  const { settings, update } = useSettings();
  const avatar = useLocalAvatar();
  const [avatarSize, setAvatarSize] = useState<number | null>(null);
  const saveTimer = useRef<number | null>(null);

  const rawSize: number = Number(settings?.appearance?.avatarSize);
  const storedSize: number = Number.isFinite(rawSize) ? clampAvatarSize(rawSize) : AVATAR_SIZE_DEFAULT;
  const size: number = avatarSize ?? storedSize;
  const theme: string = settings?.appearance?.theme || 'light';
  const style: string = settings?.appearance?.style || 'advanced';
  const scale: string = String(settings?.appearance?.scale || '100');
  const skipSplash: boolean = settings?.appearance?.skipSplash === true;
  const tipFrequency: string = settings?.appearance?.tipFrequency || 'rare';

  useEffect(() => {
    document.documentElement.style.setProperty('--avatar-size', `${size}px`);
  }, [size]);

  useEffect(() => {
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, []);

  const onAvatarSize = (next: number): void => {
    const clamped: number = clampAvatarSize(next);
    setAvatarSize(clamped);
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void avatar.refresh();
      void update((draft) => {
        draft.appearance.avatarSize = clamped;
      });
    }, 400);
  };

  const scaleOptions = [
    { value: '75', label: '75%' },
    { value: '90', label: '90%' },
    { value: '100', label: '100%' },
    { value: '110', label: '110%' },
    { value: '125', label: '125%' },
    { value: '150', label: '150%' },
    { value: '180', label: '180%' },
  ];

  const tipOptions = [
    { value: 'off', label: t('ui.never') },
    { value: 'rare', label: t('ui.occasionally_1_3') },
    { value: 'half', label: t('ui.half_the_time') },
    { value: 'always', label: t('ui.every_time') },
  ];

  return (
    <div id="settings-content-appearance" className="settings-content-panel active">
      <div className="settings-page-inner">
        <div className="settings-group">
          <h2 className="settings-group-title">{t('ui.appearance_2')}</h2>
          <p className="settings-group-desc">{t('ui.language_theme_scale_and_startup_display')}</p>

          <div className="setting-card setting-card--group">
            <div className="setting-card-head">
              <span className="setting-card-icon"><span className="icon icon-globe" /></span>
              <div>
                <div className="setting-card-title">{t('ui.language')}</div>
                <div className="setting-card-desc">{t('ui.language_used_by_the_launcher_interface')}</div>
              </div>
            </div>
            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.interface_language')}</div>
                <div className="setting-desc">{t('ui.follows_your_system_on_first_launch_you_can_change_it_anytime')}</div>
              </div>
              <div className="setting-control">
                <LanguagePicker />
              </div>
            </div>
          </div>

          <div className="setting-card setting-card--group">
            <div className="setting-card-head">
              <span className="setting-card-icon"><span className="icon icon-palette" /></span>
              <div>
                <div className="setting-card-title">{t('ui.appearance')}</div>
                <div className="setting-card-desc">{t('ui.how_the_launcher_itself_looks')}</div>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.theme')}</div>
                <div className="setting-desc">{t('ui.choose_the_launcher_theme')}</div>
              </div>
              <div className="setting-control">
                <div className="segmented" id="settings-theme">
                  <label>
                    <input
                      type="radio"
                      name="theme"
                      value="dark"
                      checked={theme === 'dark'}
                      onChange={() => {
                        applyThemeClass('dark');
                        void update((draft) => {
                          draft.appearance.theme = 'dark';
                        });
                      }}
                    />
                    <span>{t('ui.dark')}</span>
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="theme"
                      value="light"
                      checked={theme === 'light'}
                      onChange={() => {
                        applyThemeClass('light');
                        void update((draft) => {
                          draft.appearance.theme = 'light';
                        });
                      }}
                    />
                    <span>{t('ui.light')}</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.interface_style')}</div>
                <div className="setting-desc">{t('ui.choose_the_interface_style')}</div>
              </div>
              <div className="setting-control">
                <div className="segmented" id="settings-style">
                  <label>
                    <input
                      type="radio"
                      name="style"
                      value="mc"
                      checked={style === 'mc'}
                      onChange={() => {
                        applyStyleClass('mc');
                        void update((draft) => {
                          draft.appearance.style = 'mc';
                        });
                      }}
                    />
                    <span>{t('ui.style_mc')}</span>
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="style"
                      value="advanced"
                      checked={style === 'advanced'}
                      onChange={() => {
                        applyStyleClass('advanced');
                        void update((draft) => {
                          draft.appearance.style = 'advanced';
                        });
                      }}
                    />
                    <span>{t('ui.style_advanced')}</span>
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="style"
                      value="minimal"
                      checked={style === 'minimal'}
                      onChange={() => {
                        applyStyleClass('minimal');
                        void update((draft) => {
                          draft.appearance.style = 'minimal';
                        });
                      }}
                    />
                    <span>{t('ui.style_minimal')}</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.interface_scale')}</div>
                <div className="setting-desc">{t('ui.adjust_the_size_of_interface_elements')}</div>
              </div>
              <div className="setting-control">
                <Select
                  value={scale}
                  options={scaleOptions}
                  ariaLabel={t('ui.interface_scale')}
                  onChange={(value) => {
                    applyScaleValue(value);
                    void update((draft) => {
                      draft.appearance.scale = value;
                    });
                  }}
                />
              </div>
            </div>
          </div>

          <div className="setting-card setting-card--group">
            <div className="setting-card-head">
              <span className="setting-card-icon"><span className="icon icon-user" /></span>
              <div>
                <div className="setting-card-title">{t('ui.avatar')}</div>
                <div className="setting-card-desc">{t('ui.avatar_shown_on_the_launch_page_click_it_to_change')}</div>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.avatar_size')}</div>
                <div className="setting-desc">{t('ui.drag_to_adjust_32_160_px')}</div>
              </div>
              <div className="setting-control setting-control-slider">
                <input
                  type="range"
                  id="settings-avatar-size"
                  className="range-input"
                  min={AVATAR_SIZE_MIN}
                  max={AVATAR_SIZE_MAX}
                  step={2}
                  value={size}
                  onChange={(event) => onAvatarSize(Number(event.target.value))}
                />
                <span className="range-value" id="settings-avatar-size-value">{`${size} px`}</span>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.avatar_image')}</div>
                <div className="setting-desc">{t('ui.png_jpg_gif_webp_files_over_1_mb_can_be_compressed_up_to_4_mb')}</div>
              </div>
              <div className="setting-control">
                <button
                  id="settings-change-avatar"
                  className="settings-action-btn"
                  type="button"
                  onClick={() => void avatar.pick()}
                >
                  {t('ui.choose_image')}
                </button>
                <button
                  id="settings-reset-avatar"
                  className="settings-action-btn settings-action-btn-secondary"
                  type="button"
                  onClick={() => void avatar.reset()}
                >
                  {t('ui.reset')}
                </button>
              </div>
            </div>
          </div>

          <div className="setting-card setting-card--group">
            <div className="setting-card-head">
              <span className="setting-card-icon"><span className="icon icon-play" /></span>
              <div>
                <div className="setting-card-title">{t('ui.startup_display')}</div>
                <div className="setting-card-desc">{t('ui.animation_and_tips_before_the_game_starts')}</div>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.skip_splash_screen')}</div>
                <div className="setting-desc">{t('ui.go_straight_to_the_main_window_without_the_splash_screen_may_show_a_whit_a2bb2a')}</div>
              </div>
              <div className="setting-control">
                <label className="switch">
                  <input
                    type="checkbox"
                    id="skip-splash"
                    checked={skipSplash}
                    onChange={(event) => {
                      void update((draft) => {
                        draft.appearance.skipSplash = event.target.checked;
                      });
                    }}
                  />
                  <span className="slider" />
                </label>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-left">
                <div className="setting-label">{t('ui.launch_tips')}</div>
                <div className="setting-desc">{t('ui.show_a_minecraft_tip_when_the_game_starts')}</div>
              </div>
              <div className="setting-control">
                <Select
                  value={tipFrequency}
                  options={tipOptions}
                  ariaLabel={t('ui.launch_tips')}
                  onChange={(value) => {
                    void update((draft) => {
                      draft.appearance.tipFrequency = value;
                    });
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SettingsPage({
  initialTab,
  onNavigate,
}: {
  initialTab?: string;
  onNavigate: (page: PageId) => void;
}) {
  const [tab, setTab] = useState<SettingsTab>(() => {
    const requested: string = initialTab || 'game';
    return TABS.some((item) => item.id === requested) ? (requested as SettingsTab) : 'game';
  });
  const update = useUpdate();

  return (
    <div id="settings-page" className="settings-page">
      <div className="settings-sidebar" id="settings-sidebar">
        <ul className="settings-sidebar-menu">
          {TABS.map((item) => (
            <li
              key={item.id}
              id={`settings-tab-${item.id}`}
              className={`settings-sidebar-item${tab === item.id ? ' active' : ''}`}
              data-tab={item.id}
              style={item.id === 'about' && update.showBadges ? { position: 'relative' } : undefined}
              onClick={() => setTab(item.id)}
            >
              <span className={`sidebar-icon icon icon-${item.icon}`} />
              <span className="sidebar-label">{t(item.label)}</span>
              {item.id === 'about' && update.showBadges && (
                <span
                  className="update-badge"
                  style={{
                    position: 'absolute',
                    top: 6,
                    right: 8,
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
      </div>

      <div className="settings-content">
        {tab === 'game' && <GameSettingsPanel />}
        {tab === 'compatibility' && <ResetSettingsRow />}
        {tab === 'appearance' && <AppearancePanel />}
        {tab === 'download' && <DownloadSettingsPanel />}
        {tab === 'advanced' && <AdvancedSettingsPanel />}
        {tab === 'about' && <AboutSettingsPanel onNavigate={onNavigate} />}
      </div>
    </div>
  );
}
