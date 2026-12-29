import { useCallback, useEffect, useMemo, useState } from 'react';
import { t } from '../../i18n';
import type { ResourceProjectType } from '../../types';
import { ResourceDownloadSection } from '../components/ResourceDownloadSection';
import { UpdateDownloadPanel } from '../components/UpdateDownloadPanel';
import { useDialog } from '../state/dialog';
import { useDownloadActions } from '../state/download';
import { useToast } from '../state/toast';

type DownloadTab = 'versions' | 'mods' | 'shaders' | 'resourcepacks' | 'modpacks' | 'java';
type LoaderKey = 'forge' | 'neoforge' | 'fabric' | 'optifine';

interface RemoteVersion {
  id: string;
  type: string;
  releaseTime: string;
  displayName?: string;
}

interface LoaderState {
  available: boolean;
  versions: any[];
  loading: boolean;
  expanded: boolean;
  selectedId: string | null;
  selectedVersion: string | null;
}

const TABS: Array<{ id: DownloadTab; label: string }> = [
  { id: 'versions', label: 'ui.game_version' },
  { id: 'mods', label: 'ui.mods' },
  { id: 'shaders', label: 'ui.shaders' },
  { id: 'resourcepacks', label: 'ui.resource_packs' },
  { id: 'modpacks', label: 'ui.modpacks' },
  { id: 'java', label: 'ui.java_runtime' },
];

const CATEGORY_ORDER = ['release', 'snapshot', 'old_beta', 'old_alpha'];
const CATEGORY_LABEL: Record<string, string> = {
  release: 'ui.release',
  snapshot: 'ui.snapshot',
  old_beta: 'ui.old_beta',
  old_alpha: 'ui.old_alpha',
};
const CATEGORY_CLASS: Record<string, string> = {
  release: 'cat-release',
  snapshot: 'cat-snapshot',
  old_beta: 'cat-old_beta',
  old_alpha: 'cat-old_alpha',
};

const LOADERS: Array<{ key: LoaderKey; name: string; desc: string; icon: string }> = [
  { key: 'forge', name: 'Forge', desc: 'ui.forge_mod_loader', icon: 'gear' },
  { key: 'neoforge', name: 'NeoForge', desc: 'ui.neoforge_mod_loader', icon: 'loader' },
  { key: 'fabric', name: 'Fabric', desc: 'ui.fabric_mod_loader', icon: 'thread' },
  { key: 'optifine', name: 'OptiFine', desc: 'ui.optifine', icon: 'eye' },
];

function resourceTypeForTab(tab: DownloadTab): ResourceProjectType | null {
  if (tab === 'mods') return 'mod';
  if (tab === 'shaders') return 'shader';
  if (tab === 'resourcepacks') return 'resourcepack';
  if (tab === 'modpacks') return 'modpack';
  return null;
}

const JAVA_VERSIONS = ['8', '17', '21', '25'];
const JAVA_RANGES: Record<string, string> = {
  '8': 'Minecraft 1.7.10 - 1.16.5',
  '17': 'Minecraft 1.17 - 1.20.4',
  '21': 'Minecraft 1.20.5 - 1.21+',
  '25': '',
};

function categoryLabel(type: string): string {
  return t(CATEGORY_LABEL[type] || type);
}

function formatDate(dateStr: string): string {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function emptyLoader(): LoaderState {
  return {
    available: false,
    versions: [],
    loading: true,
    expanded: false,
    selectedId: null,
    selectedVersion: null,
  };
}

function VersionDetail({ version, onBack }: { version: RemoteVersion; onBack(): void }) {
  const download = useDownloadActions();
  const [loaders, setLoaders] = useState<Record<LoaderKey, LoaderState>>({
    forge: emptyLoader(),
    neoforge: emptyLoader(),
    fabric: emptyLoader(),
    optifine: emptyLoader(),
  });
  const [fabricApiAuto, setFabricApiAuto] = useState(true);

  useEffect(() => {
    let active = true;
    setLoaders({
      forge: emptyLoader(),
      neoforge: emptyLoader(),
      fabric: emptyLoader(),
      optifine: emptyLoader(),
    });
    setFabricApiAuto(true);

    void (async () => {
      const get = async (fn: () => Promise<any>) => {
        try {
          const result: any = await fn();
          return result?.success
            ? { available: result.versions.length > 0, versions: result.versions }
            : { available: false, versions: [] };
        } catch {
          return { available: false, versions: [] };
        }
      };
      const checkForge = async () => {
        const parts = version.id.split('.');
        const major = parseInt(parts[0], 10) || 1;
        const minor = parseInt(parts[1], 10) || 0;
        if (major === 1 && minor < 1) return { available: false, versions: [] };
        return get(() => window.gpcl.getForgeVersions(version.id));
      };

      const [forge, neoforge, fabric, optifine] = await Promise.all([
        checkForge(),
        get(() => window.gpcl.getNeoForgeVersions(version.id)),
        get(() => window.gpcl.getFabricVersions(version.id)),
        get(() => window.gpcl.getOptiFineVersions(version.id)),
      ]);
      if (!active) return;

      const build = (result: { available: boolean; versions: any[] }): LoaderState => ({
        available: result.available,
        versions: result.versions,
        loading: false,
        expanded: false,
        selectedId: null,
        selectedVersion: null,
      });
      setLoaders({
        forge: build(forge),
        neoforge: build(neoforge),
        fabric: build(fabric),
        optifine: build(optifine),
      });
    })();

    return () => {
      active = false;
    };
  }, [version.id]);

  const activeLoader = LOADERS.find((meta) => loaders[meta.key].selectedId) || null;

  const toggleLoader = (key: LoaderKey) => {
    const state = loaders[key];
    if (state.loading || !state.available) return;
    if (activeLoader && activeLoader.key !== key) return;
    setLoaders((prev) => ({ ...prev, [key]: { ...prev[key], expanded: !prev[key].expanded } }));
  };

  const clearLoader = (key: LoaderKey) => {
    setLoaders((prev) => ({
      ...prev,
      [key]: { ...prev[key], selectedId: null, selectedVersion: null, expanded: false },
    }));
  };

  const selectVersion = (key: LoaderKey, id: string, versionName: string) => {
    setLoaders((prev) => {
      const current = prev[key];
      if (current.selectedId === id) {
        return { ...prev, [key]: { ...current, selectedId: null, selectedVersion: null, expanded: false } };
      }
      const next = { ...prev };
      for (const meta of LOADERS) {
        if (meta.key !== key) {
          next[meta.key] = { ...prev[meta.key], selectedId: null, selectedVersion: null, expanded: false };
        }
      }
      next[key] = { ...current, selectedId: id, selectedVersion: versionName };
      return next;
    });
  };

  const startDownload = async () => {
    const loader = activeLoader
      ? {
          type: activeLoader.key,
          version: loaders[activeLoader.key].selectedId || '',
          name: activeLoader.name,
        }
      : { type: '', version: '', name: '' };
    const started = await download.beginVersionDownload(version.id, loader, fabricApiAuto);
    if (started) onBack();
  };

  return (
    <div id="version-detail-page" className="version-detail-page">
      <button id="detail-back-btn" className="detail-back-btn" type="button" onClick={onBack}>
        <span className="icon icon-arrow-left" /> {t('ui.back_to_list')}
      </button>
      <div className="detail-content">
        <div className="detail-header">
          <div className="detail-version-id" id="detail-version-id">
            Minecraft {version.id}
          </div>
          <div className="detail-version-type" id="detail-version-type">
            {categoryLabel(version.type)}
          </div>
        </div>
        <div className="detail-info-grid">
          <div className="detail-info-item">
            <span className="detail-info-label">{t('ui.version_type')}</span>
            <span className="detail-info-value" id="detail-type-label">
              <span className={`icon icon-dot ${CATEGORY_CLASS[version.type] || 'cat-other'}`} />{' '}
              {categoryLabel(version.type)}
            </span>
          </div>
          <div className="detail-info-item">
            <span className="detail-info-label">{t('ui.released')}</span>
            <span className="detail-info-value" id="detail-release-time">
              {formatDate(version.releaseTime) || t('ui.unknown')}
            </span>
          </div>
        </div>

        <div className="detail-options" id="mod-loader-options">
          {LOADERS.map((meta) => {
            const state = loaders[meta.key];
            const incompatible = Boolean(activeLoader && activeLoader.key !== meta.key);
            let badgeText: string;
            let badgeClass: string;
            if (state.loading) {
              badgeText = t('ui.checking_2');
              badgeClass = 'detail-option-badge';
            } else if (!state.available) {
              badgeText = t('ui.unavailable');
              badgeClass = 'detail-option-badge unavailable';
            } else if (incompatible) {
              badgeText = t('ui.incompatible_with_name', { name: activeLoader?.name || '' });
              badgeClass = 'detail-option-badge unavailable';
            } else {
              badgeText = state.selectedId ? String(state.selectedVersion || t('ui.selected')) : t('ui.available');
              badgeClass = 'detail-option-badge available';
            }
            const cardClass = `detail-option-card${!state.loading && !state.available ? ' not-available' : ''}${state.available && incompatible ? ' incompatible' : ''}`;

            return (
              <div key={meta.key} className={cardClass} id={`${meta.key}-option`} data-loader={meta.key}>
                <div className="detail-option-header" onClick={() => toggleLoader(meta.key)}>
                  <div className="detail-option-left">
                    <span className={`detail-option-icon icon icon-${meta.icon}`} />
                    <div className="detail-option-text">
                      <span className="detail-option-name">
                        {meta.key === 'optifine' ? t('ui.optifine') : meta.name}
                      </span>
                      <span className="detail-option-desc">{t(meta.desc)}</span>
                    </div>
                  </div>
                  <div className="detail-option-right">
                    {state.selectedId && (
                      <button
                        className="detail-option-clear"
                        id={`${meta.key}-clear`}
                        type="button"
                        title={t('ui.remove')}
                        onClick={(event) => {
                          event.stopPropagation();
                          clearLoader(meta.key);
                        }}
                      >
                        <span className="icon icon-close" />
                      </button>
                    )}
                    <span className={badgeClass} id={`${meta.key}-badge`}>
                      {badgeText}
                    </span>
                    <span className={`detail-option-arrow icon icon-chevron${state.expanded ? ' expanded' : ''}`} />
                  </div>
                </div>

                {state.expanded && state.available && (
                  <div className="detail-option-content" id={`${meta.key}-content`}>
                    <div className="detail-option-versions" id={`${meta.key}-versions`}>
                      {state.versions.map((item: any) => (
                        <div
                          key={item.id}
                          className={`detail-option-version-item${state.selectedId === item.id ? ' selected' : ''}`}
                          data-version-id={item.id}
                          data-version={item.version}
                          onClick={() => selectVersion(meta.key, item.id, item.version)}
                        >
                          <span className="detail-option-version-name">{item.name}</span>
                          <span className="detail-option-version-check">
                            <span className="icon icon-check" />
                          </span>
                        </div>
                      ))}
                    </div>
                    {meta.key === 'fabric' && (
                      <label className="detail-option-auto">
                        <input
                          type="checkbox"
                          id="fabric-api-auto"
                          checked={fabricApiAuto}
                          onChange={(event) => setFabricApiAuto(event.target.checked)}
                        />
                        <span>{t('ui.also_install_fabric_api_recommended')}</span>
                      </label>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <button
          id="detail-download-btn"
          className="detail-download-btn"
          type="button"
          onClick={() => void startDownload()}
        >
          {t('ui.download')}
        </button>
      </div>
    </div>
  );
}

function JavaSection() {
  const download = useDownloadActions();
  const { confirm } = useDialog();
  const { show: showToast } = useToast();
  const [installed, setInstalled] = useState<Record<string, boolean>>({});
  const [installing, setInstalling] = useState(false);

  const refresh = useCallback(async () => {
    const result: Record<string, boolean> = {};
    for (const version of JAVA_VERSIONS) {
      try {
        const data: any = await window.gpcl.checkJava(version);
        result[version] = Boolean(data?.installed);
      } catch {
        result[version] = false;
      }
    }
    setInstalled(result);
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const install = async (version: string) => {
    if (installing) return;
    setInstalling(true);
    try {
      const result: any = await download.startJavaInstall(version);
      if (result?.success) {
        setInstalled((prev) => ({ ...prev, [version]: true }));
      }
    } catch (error: any) {
      showToast('ui.installation_failed', error?.message || String(error), 'error', 'java-install-failed');
    } finally {
      setInstalling(false);
    }
  };

  const uninstall = async (version: string) => {
    const confirmed = await confirm({
      title: t('ui.confirm_uninstall'),
      message: t('ui.uninstall_java_version', { version }),
      confirmText: t('ui.uninstall'),
      cancelText: t('ui.cancel'),
      danger: true,
    });
    if (!confirmed) return;

    showToast('ui.uninstalling', t('ui.uninstalling_java_version', { version }), 'info', 'java-uninstalling');
    try {
      const result: any = await window.gpcl.uninstallJava(version);
      if (result?.success) {
        showToast('ui.uninstalled', t('ui.java_version_uninstalled', { version }), 'success', 'java-uninstall-success');
        setInstalled((prev) => ({ ...prev, [version]: false }));
      } else {
        throw new Error(result?.error || t('ui.unknown_error'));
      }
    } catch (error: any) {
      showToast('ui.uninstall_failed', error?.message || String(error), 'error', 'java-uninstall-failed');
    } finally {
      void refresh();
    }
  };

  const installedList = JAVA_VERSIONS.filter((version) => installed[version]);
  const missingList = JAVA_VERSIONS.filter((version) => !installed[version]);
  const allInstalled = installedList.length === JAVA_VERSIONS.length;

  return (
    <div id="java-download-section" className="java-download-section">
      <h4 className="section-title">{t('ui.java_runtime')}</h4>
      <p className="section-desc">{t('ui.download_and_install_the_java_runtime_minecraft_needs')}</p>
      <div
        id="java-install-status"
        className="java-install-status"
        style={{ background: allInstalled ? 'rgba(76, 175, 80, 0.15)' : 'rgba(79, 195, 247, 0.08)' }}
      >
        {allInstalled ? (
          <>
            <span className="icon icon-check-circle icon-success" />{' '}
            {t('ui.all_java_versions_are_installed_any_minecraft_version_can_run')}
          </>
        ) : (
          t('ui.java_installed_installed_java_missing_missing', {
            installed: installedList.join(', ') || t('ui.none'),
            missing: missingList.join(', '),
          })
        )}
      </div>
      <div className="java-version-selector">
        <div className="java-version-grid" id="java-version-grid">
          {JAVA_VERSIONS.map((version) => {
            const isInstalled = Boolean(installed[version]);
            const badgeText = isInstalled
              ? t('ui.installed')
              : version === '17'
                ? t('ui.recommended_2')
                : '';
            return (
              <div key={version} className={`java-version-card${isInstalled ? ' installed' : ''}`} data-version={version}>
                <div className="java-version-header">
                  <span className="java-version-num">Java {version}</span>
                  <span
                    className={`java-version-badge${isInstalled ? ' installed' : ''}`}
                    id={`java-${version}-status`}
                  >
                    {badgeText}
                  </span>
                </div>
                <div className="java-version-info">
                  <div className="java-info-row">
                    <span className="info-label">{t('ui.for_versions')}</span>
                    <span className="info-value">
                      {version === '25' ? t('ui.minecraft_1_21_latest') : JAVA_RANGES[version]}
                    </span>
                  </div>
                </div>
                <button
                  className={`java-install-btn${isInstalled ? ' installed' : ''}`}
                  data-version={version}
                  type="button"
                  disabled={installing}
                  onClick={() => (isInstalled ? void uninstall(version) : void install(version))}
                >
                  {isInstalled ? t('ui.uninstall') : t('ui.install')}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function DownloadPage() {
  const download = useDownloadActions();
  const [tab, setTab] = useState<DownloadTab>('versions');
  const [remoteVersions, setRemoteVersions] = useState<RemoteVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({
    release: false,
    snapshot: true,
    old_beta: true,
    old_alpha: true,
  });
  const [detail, setDetail] = useState<RemoteVersion | null>(null);
  const [resourceType, setResourceType] = useState<ResourceProjectType>('mod');
  const [resourceActivation, setResourceActivation] = useState(0);

  const loadRemote = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    let versions: any[] = [];
    try {
      versions = await window.gpcl.getVersionManifest();
    } catch {}
    if (!versions || versions.length === 0) {
      try {
        const cached = await window.gpcl.readJsonFile('cache', 'remote_versions.json');
        if (cached) versions = cached;
      } catch {}
    }
    if (!versions || versions.length === 0) {
      setLoadError(true);
      setLoading(false);
      return;
    }
    try {
      await window.gpcl.writeJsonFile('cache', 'remote_versions.json', versions);
    } catch {}
    setRemoteVersions(versions);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadRemote();
  }, [loadRemote]);

  const versionMap = useMemo(() => {
    const map: Record<string, RemoteVersion[]> = {};
    for (const version of remoteVersions) {
      if (!version?.type) continue;
      if (!map[version.type]) map[version.type] = [];
      map[version.type].push(version);
    }
    return map;
  }, [remoteVersions]);

  const isResourceTab = resourceTypeForTab(tab) !== null;

  return (
    <div id="download-page" className="download-page">
      <div className="download-top">
        <div className="download-header">
          <h3>{t('ui.download')}</h3>
        </div>
        <div className="download-tabs">
          {TABS.map((item) => (
            <button
              key={item.id}
              id={`download-tab-${item.id}`}
              className={`download-tab${tab === item.id ? ' active' : ''}`}
              type="button"
              onClick={() => {
                const nextType: ResourceProjectType | null = resourceTypeForTab(item.id);
                setTab(item.id);
                if (nextType) {
                  setResourceType(nextType);
                  setResourceActivation((value) => value + 1);
                }
              }}
            >
              {t(item.label)}
            </button>
          ))}
        </div>
      </div>

      <UpdateDownloadPanel />

      <div id="download-status" className="status-message">
        {download.pageStatus}
      </div>

      <ResourceDownloadSection
        active={isResourceTab}
        activation={resourceActivation}
        projectType={resourceType}
        remoteVersions={remoteVersions}
      />

      {tab === 'versions' &&
        (detail ? (
          <VersionDetail version={detail} onBack={() => setDetail(null)} />
        ) : (
          <div id="version-list-section" className="version-list-section">
            <div className="version-list-header">
              <h4 className="section-title">{t('ui.game_version')}</h4>
              <div className="version-list-meta">
                <span id="version-count-label" className="version-count-label">
                  {loading
                    ? t('ui.loading')
                    : t('ui.count_versions_in_total', { count: remoteVersions.length })}
                </span>
                <button
                  id="refresh-btn-page"
                  className={`refresh-btn${loadError ? '' : ' hidden'}`}
                  type="button"
                  onClick={() => void loadRemote()}
                >
                  {t('ui.refresh_versions')}
                </button>
              </div>
            </div>
            <div id="version-list-container" className="version-list-container">
              {loading ? (
                <div className="version-list-loading">{t('ui.loading_versions')}</div>
              ) : loadError ? (
                <div className="version-list-error">
                  {t('ui.could_not_load_remote_versions')}
                  <br />
                  <button
                    className="refresh-btn"
                    type="button"
                    style={{ marginTop: 12 }}
                    onClick={() => void loadRemote()}
                  >
                    {t('ui.retry')}
                  </button>
                </div>
              ) : (
                CATEGORY_ORDER.map((type) => {
                  const items = versionMap[type];
                  if (!items || items.length === 0) return null;
                  const isCollapsed = Boolean(collapsed[type]);
                  return (
                    <div key={type} className="version-category" data-category={type}>
                      <div
                        className="version-category-header"
                        onClick={() => setCollapsed((prev) => ({ ...prev, [type]: !prev[type] }))}
                      >
                        <span className={`version-category-arrow${isCollapsed ? ' collapsed' : ''}`}>
                          <span className="icon icon-chevron" />
                        </span>
                        <span className="version-category-icon">
                          <span className={`icon icon-dot ${CATEGORY_CLASS[type] || 'cat-other'}`} />
                        </span>
                        <span className="version-category-name">{categoryLabel(type)}</span>
                        <span className="version-category-count">
                          {t('ui.count_versions', { count: items.length })}
                        </span>
                      </div>
                      <div className={`version-category-items${isCollapsed ? ' collapsed' : ''}`}>
                        {items.map((version) => (
                          <div
                            key={version.id}
                            className="version-item"
                            data-version-id={version.id}
                            onClick={(event) => {
                              event.stopPropagation();
                              setDetail(version);
                            }}
                          >
                            <span className="version-item-id">{version.displayName || version.id}</span>
                            <span className="version-item-time">{formatDate(version.releaseTime)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ))}

      {tab === 'java' && <JavaSection />}
    </div>
  );
}
