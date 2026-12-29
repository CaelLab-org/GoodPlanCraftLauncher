import { useEffect, useRef, useState } from 'react';
import {
  LOCALES,
  getLocaleMeta,
  getSystemLocale,
  registerDictionary,
  setLocale,
  t,
  type LocaleMeta,
} from '../../i18n';
import { foldText } from '../../shared';
import { notifyLocaleChanged } from '../state/locale';
import { useSettings } from '../state/settings';

interface WelcomeLanguage {
  code: string;
  name: string;
  detail: string;
}

const STYLES = [
  {
    id: 'mc',
    name: 'ui.style_mc',
    desc: 'ui.style_mc_desc',
  },
  {
    id: 'advanced',
    name: 'ui.style_advanced',
    desc: 'ui.style_advanced_desc',
  },
  {
    id: 'minimal',
    name: 'ui.style_minimal',
    desc: 'ui.style_minimal_desc',
  },
];

function applyWelcomeStyle(style: string): void {
  const value: string = ['mc', 'advanced', 'minimal'].includes(style) ? style : 'advanced';
  document.body.classList.remove('style-mc', 'style-advanced', 'style-minimal');
  document.body.classList.add(`style-${value}`);
}

export function WelcomeOverlay() {
  const initial: any = (window.gpcl as any)?.initialI18n;
  const firstRun: boolean = Boolean(initial?.firstRun);
  const systemCode: string = String(initial?.systemLocale || 'zh-CN');
  const { settings, update, reload } = useSettings();
  const [visible, setVisible] = useState(false);
  const [slide, setSlide] = useState(0);
  const [choice, setChoice] = useState('auto');
  const [style, setStyle] = useState('advanced');
  const [query, setQuery] = useState('');
  const initialized = useRef(false);
  const lastSlide: number = 3;

  useEffect(() => {
    if (!firstRun || !settings || initialized.current) return;
    initialized.current = true;
    setChoice(String(settings.general?.language || 'auto'));
    const currentStyle: string = String(settings.appearance?.style || 'advanced');
    setStyle(currentStyle);
    applyWelcomeStyle(currentStyle);
    setVisible(true);
  }, [firstRun, settings]);

  useEffect(() => {
    if (!visible) return;
    const appLayout: HTMLElement | null = document.querySelector('.app-layout');
    appLayout?.setAttribute('inert', '');
    return () => appLayout?.removeAttribute('inert');
  }, [visible]);

  const system: LocaleMeta = getLocaleMeta(systemCode);
  const choices: WelcomeLanguage[] = [
    {
      code: 'auto',
      name: t('ui.follow_system_named', { name: system.nativeName }),
      detail: t('ui.use_the_operating_system_language'),
    },
    ...LOCALES.map((meta) => ({ code: meta.code, name: meta.nativeName, detail: meta.englishName })),
  ];

  if (!firstRun || !visible) return null;

  const needle: string = foldText(query.trim());
  const items: WelcomeLanguage[] = needle
    ? choices.filter((item) => foldText(`${item.name} ${item.detail} ${item.code}`).includes(needle))
    : choices;
  const last: boolean = slide === lastSlide;

  const go = (next: number): void => {
    setSlide(Math.max(0, Math.min(lastSlide, next)));
  };

  const pickLanguage = async (code: string): Promise<void> => {
    const result: any = await window.gpcl.setLanguage(code);
    if (!result || !result.success) return;
    const locale: string = result.locale || (code === 'auto' ? getSystemLocale() : code);
    registerDictionary(locale, result.dictionary);
    setLocale(locale);
    setChoice(code);
    notifyLocaleChanged();
    void reload();
  };

  const selectStyle = (value: string): void => {
    setStyle(value);
    applyWelcomeStyle(value);
    void update((draft) => {
      draft.appearance.style = value;
    });
  };

  const finish = async (): Promise<void> => {
    setVisible(false);
    try {
      await window.gpcl.completeWelcome();
    } catch {}
    void reload();
  };

  return (
    <div id="welcome-overlay" className="welcome-overlay">
      <div className="welcome-card" role="dialog" aria-modal="true" aria-labelledby="welcome-heading">
        <div className="welcome-top">
          <span className="welcome-brand">
            <span className="welcome-brand-mark" aria-hidden="true" />
            <span>GoodPlanCraftLauncher</span>
          </span>
        </div>

        <div className="welcome-viewport">
          <div
            className="welcome-track"
            id="welcome-track"
            style={{ transform: `translateX(-${slide * 100}%)` }}
          >
            <section className={`welcome-slide${slide === 0 ? ' is-active' : ''}`} data-slide="0" inert={slide !== 0}>
              <div className="welcome-art welcome-art-hero" aria-hidden="true">
                <svg viewBox="0 0 200 200">
                  <circle cx="100" cy="100" r="78" className="welcome-art-bg" />
                  <g className="welcome-block">
                    <path d="M100 40 L157 72 L100 104 L43 72 Z" className="welcome-block-top" />
                    <path d="M43 72 L100 104 L100 167 L43 135 Z" className="welcome-block-left" />
                    <path d="M157 72 L100 104 L100 167 L157 135 Z" className="welcome-block-right" />
                    <rect x="66" y="76" width="9" height="9" className="welcome-block-pixel" />
                    <rect x="117" y="86" width="8" height="8" className="welcome-block-pixel" />
                    <rect x="59" y="103" width="7" height="7" className="welcome-block-pixel" />
                    <rect x="127" y="114" width="9" height="9" className="welcome-block-pixel" />
                  </g>
                  <circle cx="154" cy="48" r="7" className="welcome-spark" />
                  <circle cx="48" cy="128" r="4" className="welcome-spark welcome-spark-dim" />
                </svg>
              </div>
              <h2 id="welcome-heading" className="welcome-heading">
                {t('ui.welcome_title')}
              </h2>
              <p className="welcome-copy">{t('ui.welcome_subtitle')}</p>
            </section>

            <section className={`welcome-slide${slide === 1 ? ' is-active' : ''}`} data-slide="1" inert={slide !== 1}>
              <h2 className="welcome-heading">{t('ui.welcome_language_title')}</h2>
              <p className="welcome-copy">{t('ui.welcome_language_desc')}</p>
              <div className="welcome-language-search">
                <span className="icon icon-search" />
                <input
                  id="welcome-language-search"
                  type="text"
                  placeholder={t('ui.search_languages')}
                  autoComplete="off"
                  spellCheck={false}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              <div id="welcome-language-list" className="welcome-language-list" role="listbox">
                {items.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    className={`welcome-language-item${item.code === choice ? ' is-selected' : ''}`}
                    data-code={item.code}
                    role="option"
                    aria-selected={item.code === choice}
                    onClick={() => void pickLanguage(item.code)}
                  >
                    <span className="welcome-language-text">
                      <span className="welcome-language-native">{item.name}</span>
                      <span className="welcome-language-meta">{item.detail}</span>
                    </span>
                    {item.code === choice && <span className="icon icon-check" />}
                  </button>
                ))}
              </div>
            </section>

            <section className={`welcome-slide${slide === 2 ? ' is-active' : ''}`} data-slide="2" inert={slide !== 2}>
              <h2 className="welcome-heading">{t('ui.welcome_style_title')}</h2>
              <p className="welcome-copy">{t('ui.welcome_style_desc')}</p>
              <div className="welcome-style-grid">
                {STYLES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`welcome-style-card${style === item.id ? ' is-selected' : ''}`}
                    data-style={item.id}
                    onClick={() => selectStyle(item.id)}
                  >
                    <span className={`welcome-style-preview preview-${item.id}`} aria-hidden="true">
                      <span className="preview-bar" />
                      <span className="preview-line preview-line-1" />
                      <span className="preview-line preview-line-2" />
                      <span className="preview-chip" />
                    </span>
                    <span className="welcome-style-name">{t(item.name)}</span>
                    <span className="welcome-style-desc">{t(item.desc)}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className={`welcome-slide${slide === 3 ? ' is-active' : ''}`} data-slide="3" inert={slide !== 3}>
              <div className="welcome-art welcome-art-ready" aria-hidden="true">
                <svg viewBox="0 0 200 200">
                  <circle cx="100" cy="100" r="78" className="welcome-art-bg" />
                  <circle cx="100" cy="100" r="52" className="welcome-ready-ring" />
                  <path d="M76 102 L93 121 L128 80" className="welcome-ready-check" />
                </svg>
              </div>
              <h2 className="welcome-heading">{t('ui.welcome_ready_title')}</h2>
              <p className="welcome-copy">{t('ui.welcome_ready_desc')}</p>
            </section>
          </div>
        </div>

        <div className="welcome-footer">
          <div className="welcome-dots" id="welcome-dots">
            {[0, 1, 2, 3].map((index) => (
              <button
                key={index}
                type="button"
                className={`welcome-dot${index === slide ? ' is-on' : ''}`}
                aria-label={t('ui.welcome_step_of', { current: index + 1, total: 4 })}
                aria-selected={index === slide}
                onClick={() => go(index)}
              />
            ))}
          </div>
          <div className="welcome-actions">
            <button
              type="button"
              id="welcome-skip"
              className={`welcome-skip${last ? ' hidden' : ''}`}
              onClick={() => void finish()}
            >
              {t('ui.welcome_skip')}
            </button>
            <button
              type="button"
              id="welcome-next"
              className="welcome-next"
              onClick={() => {
                if (slide < lastSlide) go(slide + 1);
                else void finish();
              }}
            >
              {t(last ? 'ui.welcome_start' : 'ui.welcome_continue')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
