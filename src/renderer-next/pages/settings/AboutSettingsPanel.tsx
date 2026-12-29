import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type SyntheticEvent } from 'react';
import { docsUrl, t } from '../../../i18n';
import { useSettings } from '../../state/settings';
import { useUpdate, type UpdateVersion } from '../../state/update';
import type { PageId } from '../../App';

const WEBSITE_URL = 'https://gamets.caellab.com/gpcl/';
const GITHUB_URL = 'https://github.com/CaelLab-org/GoodPlanCraftLauncher';
const EMAIL_URL = 'mailto:gamets@caellab.com';

function UpdateVersionCards({ versions }: { versions: UpdateVersion[] }) {
  const cards = [...versions].reverse();
  return (
    <div className="update-versions-list">
      {cards.map((version, index) => {
        const isNewest = index === 0;
        return (
          <div key={`${version.version}-${index}`} className={`update-version-card ${isNewest ? 'newest' : ''}`}>
            <div className="update-card-header">
              <span className="update-card-version">{version.version}</span>
              {isNewest && <span className="update-card-badge">{t('ui.newest')}</span>}
            </div>
            {version.title && (
              <div className="update-card-title" dangerouslySetInnerHTML={{ __html: version.title }} />
            )}
            {version.log && (
              <div className="update-card-log" dangerouslySetInnerHTML={{ __html: version.log }} />
            )}
          </div>
        );
      })}
    </div>
  );
}

export function AboutSettingsPanel({ onNavigate }: { onNavigate(page: PageId): void }) {
  const { settings, update } = useSettings();
  const updateApi = useUpdate();

  const [versionLabel, setVersionLabel] = useState(() => t('ui.version_2'));
  const [runtime, setRuntime] = useState({
    app: '-',
    electron: '-',
    chrome: '-',
    platform: '-',
  });
  const [licenseText, setLicenseText] = useState(() => t('ui.loading_license'));
  const licenseLoadedRef = useRef<'0' | '1' | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      let version = '';
      try {
        version = await window.gpcl.getAppVersion();
      } catch {}
      if (active && version) {
        setVersionLabel(t('ui.version_version', { version }));
      }

      try {
        const info: any = await window.gpcl.getRuntimeInfo();
        if (active) {
          setRuntime({
            app: info?.appVersion || '-',
            electron: info?.electron || '-',
            chrome: info?.chrome || '-',
            platform: info?.platform || '-',
          });
        }
      } catch {}
    })();

    return () => {
      active = false;
    };
  }, []);

  const autoCheckUpdate = settings?.advanced?.autoCheckUpdate !== false;
  const autoUpdate = settings?.advanced?.autoUpdate !== false;
  const count = updateApi.allNewerVersions.length;
  const checkLabel = updateApi.manualChecking
    ? t('ui.checking')
    : updateApi.available
      ? t('ui.count_new_version_s_available', { count })
      : updateApi.manualChecked === null
        ? t('ui.check_for_updates')
        : t('ui.up_to_date');
  const showManualResult = updateApi.manualChecked !== null;
  const showUpdateButtons = showManualResult && updateApi.available;

  const openLink = (event: ReactMouseEvent<HTMLAnchorElement>, url: string) => {
    event.preventDefault();
    if (window.gpcl && window.gpcl.openExternal) void window.gpcl.openExternal(url);
  };

  const goDownload = () => {
    if (!updateApi.available || updateApi.allNewerVersions.length === 0) return;
    onNavigate('download');
    const newest = updateApi.allNewerVersions[updateApi.allNewerVersions.length - 1];
    void updateApi.startUpdateDownload(newest.version);
  };

  const onLicenseToggle = async (event: SyntheticEvent<HTMLDetailsElement>): Promise<void> => {
    const details = event.currentTarget;
    if (!details.open || licenseLoadedRef.current === '1') return;
    licenseLoadedRef.current = '1';
    try {
      const text: string = await window.gpcl.getLicenseText();
      setLicenseText(text || t('ui.could_not_read_the_license'));
    } catch {
      setLicenseText(t('ui.could_not_read_the_license'));
      licenseLoadedRef.current = '0';
    }
  };

  return (
    <div id="settings-content-about" className="settings-content-panel active">
      <div className="settings-page-inner">
        <div className="settings-group">
          <h2 className="settings-group-title">{t('ui.about')}</h2>
          <p className="settings-group-desc">{t('ui.project_information_links_and_license')}</p>

          <div className="setting-card about-card about-hero">
            <div className="about-header">
              <img src="../static/icon/GPCL.png" alt={t('ui.icon')} className="about-icon" />
              <div className="about-info">
                <div className="about-title">GoodPlanCraftLauncher</div>
                <div className="about-version" id="about-version">
                  {versionLabel}
                </div>
                <div className="about-byline">{t('ui.caellab_2')}</div>
              </div>
            </div>
            <div className="about-actions">
              <button
                id="check-update-btn"
                className={`check-update-btn${updateApi.available ? ' new-version' : ''}`}
                type="button"
                disabled={updateApi.manualChecking}
                onClick={() => void updateApi.checkNow()}
              >
                {checkLabel}
              </button>
              <button
                id="go-download-btn"
                className={`go-download-btn${showUpdateButtons ? '' : ' hidden'}`}
                type="button"
                onClick={goDownload}
              >
                {t('ui.download_now')}
              </button>
              <button
                id="open-website-btn"
                className={`go-download-btn go-download-btn-secondary${showUpdateButtons ? '' : ' hidden'}`}
                type="button"
                onClick={(event) => {
                  if (window.gpcl && window.gpcl.openExternal) void window.gpcl.openExternal(WEBSITE_URL);
                }}
              >
                {t('ui.open_website')}
              </button>
            </div>
            <div
              id="update-status"
              className={`update-status${showManualResult ? ' show' : ''}${
                showManualResult && updateApi.available ? ' has-update' : ''
              }`}
            >
              {showManualResult && updateApi.available && (
                <>
                  <div className="update-log-title">
                    {t('ui.count_new_version_s_available_2', { count })}
                  </div>
                  <UpdateVersionCards versions={updateApi.allNewerVersions} />
                </>
              )}
              {showManualResult && !updateApi.available && t('ui.you_re_on_the_latest_version')}
            </div>

            <div className="auto-update-setting">
              <div className="setting-row">
                <div className="setting-left">
                  <div className="setting-label">{t('ui.check_for_updates_automatically')}</div>
                  <div className="setting-desc">{t('ui.check_for_a_new_version_at_startup')}</div>
                </div>
                <div className="setting-control">
                  <label className="switch">
                    <input
                      type="checkbox"
                      id="auto-check-update"
                      checked={autoCheckUpdate}
                      onChange={(event) => {
                        void update((draft) => {
                          draft.advanced.autoCheckUpdate = event.target.checked;
                        });
                      }}
                    />
                    <span className="slider" />
                  </label>
                </div>
              </div>
              <div className="setting-row setting-row-indent">
                <div className="setting-left">
                  <div className="setting-label">{t('ui.install_updates_automatically')}</div>
                  <div className="setting-desc">
                    {t('ui.download_new_versions_in_the_background_and_install_them_when_the_launcher_exits')}
                  </div>
                </div>
                <div className="setting-control">
                  <label className="switch">
                    <input
                      type="checkbox"
                      id="auto-update"
                      checked={autoUpdate}
                      onChange={(event) => {
                        void update((draft) => {
                          draft.advanced.autoUpdate = event.target.checked;
                        });
                      }}
                    />
                    <span className="slider" />
                  </label>
                </div>
              </div>
            </div>
          </div>

          <div className="setting-card about-section">
            <h3 className="about-section-title">{t('ui.links')}</h3>
            <div className="about-links">
              <a className="about-link" href={WEBSITE_URL} onClick={(event) => openLink(event, WEBSITE_URL)}>
                <span className="icon icon-globe" />
                <span>
                  <b>{t('ui.website')}</b>
                  <small>gamets.caellab.com/gpcl</small>
                </span>
              </a>
              <a className="about-link" href={GITHUB_URL} onClick={(event) => openLink(event, GITHUB_URL)}>
                <span className="icon icon-github" />
                <span>
                  <b>{t('ui.github_repository')}</b>
                  <small>CaelLab-org/GoodPlanCraftLauncher</small>
                </span>
              </a>
              <a className="about-link" href={EMAIL_URL} onClick={(event) => openLink(event, EMAIL_URL)}>
                <span className="icon icon-mail" />
                <span>
                  <b>{t('ui.email')}</b>
                  <small>gamets@caellab.com</small>
                </span>
              </a>
              <a
                className="about-link"
                id="about-help-link"
                href={docsUrl('')}
                onClick={(event) => openLink(event, docsUrl(''))}
              >
                <span className="icon icon-book" />
                <span>
                  <b>{t('ui.help')}</b>
                  <small>{t('ui.installation_sign_in_java_and_mods')}</small>
                </span>
              </a>
            </div>
          </div>

          <div className="setting-card about-section">
            <h3 className="about-section-title">{t('ui.developer')}</h3>
            <div className="about-developer">
              <img src="../static/more/avatar/yunyun.jpg" alt="Yunyun" className="developer-avatar" />
              <div className="developer-info">
                <div className="developer-name">Yunyun</div>
                <div className="developer-role">{t('ui.developer_of_goodplancraftlauncher')}</div>
              </div>
            </div>
          </div>

          <div className="setting-card about-section">
            <h3 className="about-section-title">{t('ui.license')}</h3>
            <p className="about-text">
              {t('ui.caellab_by_sa_code_license_version_3_or_any_later_version_the_full_terms_fbe1ca')}
              <a href={WEBSITE_URL} target="_blank" rel="noopener">
                gamets.caellab.com/gpcl
              </a>
              。
            </p>
            <details className="license-details" id="license-details" onToggle={(event) => void onLicenseToggle(event)}>
              <summary>
                {t('ui.view_the_full_license')} <span className="icon icon-chevron" />
              </summary>
              <pre className="license-text" id="license-text">
                {licenseText}
              </pre>
            </details>
          </div>

          <div className="setting-card about-section">
            <h3 className="about-section-title">{t('ui.runtime')}</h3>
            <div className="runtime-grid" id="about-runtime-grid">
              <div className="runtime-item">
                <span>{t('ui.launcher')}</span>
                <b id="runtime-app">{runtime.app}</b>
              </div>
              <div className="runtime-item">
                <span>Electron</span>
                <b id="runtime-electron">{runtime.electron}</b>
              </div>
              <div className="runtime-item">
                <span>Chromium</span>
                <b id="runtime-chrome">{runtime.chrome}</b>
              </div>
              <div className="runtime-item runtime-item-wide">
                <span>{t('ui.system')}</span>
                <b id="runtime-platform">{runtime.platform}</b>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
